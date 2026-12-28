'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Attachment, Conversation, Idioma, Message } from '@aditum-chat/shared';
import { firstName, categoryLabel, formatTicketNumber } from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import {
  agentEditMessage,
  agentSendAttachment,
  agentSendMessage,
  destinosNoLeidos,
  ensureAgentConversation,
  ensureAgentGroupConversation,
  fmtHora,
  iniciales,
  setWaitingOnCustomer,
  toggleReaction,
  updateConversation,
  useContactThread,
  useCsat,
  useGroupThread,
  useTeam,
  type Row,
  type ThreadRow,
} from '@/lib/data';
import { threadKeyOf, useActiveInvestigations } from '@/lib/data-investigations';
import { ConvertTicketModal } from './ConvertTicketModal';
import { EmojiPicker } from './EmojiPicker';
import { MessageMenu, type MessageAction } from './MessageMenu';
import {
  InvestigationPanel,
  recallInvestigationPanel,
  rememberInvestigationPanel,
  type InvestigationPane,
  type InvestigationRequest,
} from './InvestigationPanel';
import { ResizeHandle, useColumnWidth, useMediaQuery } from './ResizeHandle';
import { ResolveModal } from './ResolveModal';
import { TicketDetailModal } from './TicketDetailModal';
import { VisorAdjuntos, type VisorItem } from './VisorAdjuntos';

/** What the side panel always leaves for the chat. */
export const CHAT_MIN_WIDTH = 320;

export interface ConversationViewHandle {
  scrollToConversation(convId: string): void;
  /** Refresca el bloque de una conversación (mensaje nuevo, p. ej. ticket) y salta a ella. */
  refrescarYVer(convId: string): Promise<void>;
  /** Opens the Investigar panel on this chat's list. */
  abrirInvestigaciones(): void;
}

// Storage rules cap attachments at 25 MB; reject earlier for better UX.
const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ConversationView = forwardRef<
  ConversationViewHandle,
  {
    conv: Row<Conversation>;
    onBack?: () => void;
    /** Abre otra conversación en el inbox (ej. "Ver conversación del bot"). */
    onOpenConversation?: (convId: string) => void;
    /** Opens the context panel as a mobile drawer (button only shows below lg). */
    onOpenContext?: () => void;
    /** Estado del panel de contexto colapsado (escritorio). */
    ctxColapsado?: boolean;
    /** Toggle del panel de contexto (escritorio); si no viene, no hay panel. */
    onToggleCtx?: () => void;
    /** Abre directo en la pestaña Investigar, mostrando esta investigación. */
    investigacionId?: string | null;
    /** Tells the inbox when the side panel opens, since it takes the context panel's place. */
    onInvestigarChange?: (open: boolean) => void;
    /** Shared with the context panel, so swapping one for the other doesn't move the chat. */
    anchoPanel: ReturnType<typeof useColumnWidth>;
  }
>(function ConversationView(
  { conv, onBack, onOpenConversation, onOpenContext, ctxColapsado, onToggleCtx, investigacionId, onInvestigarChange, anchoPanel },
  ref,
) {
  const { agent } = useAuth();
  const t = useT();
  const esSm = useMediaQuery('(min-width: 640px)');
  const team = useTeam();
  const idioma = agent?.idioma ?? 'es';
  const c = conv.data;
  const grupo = c.tipo === 'grupo';

  // Ambos son hilos continuos segmentados: el grupo encadena sus segmentos por
  // cliente; la directa, las conversaciones del contacto.
  const directaThread = useContactThread(grupo ? null : (c.contactId ?? null));
  const grupoThread = useGroupThread(grupo ? (c.groupId ?? null) : null);
  const thread = grupo ? grupoThread : directaThread;

  const filas: ThreadRow[] = thread.filas;
  const vistos = useMemo(() => mensajesVistos(thread.filas, thread.convPorId), [thread.filas, thread.convPorId]);
  const hayMas = thread.hayMas;
  const cargando = thread.cargando;
  const listo = thread.listo;
  const loadOlder = thread.loadOlder;
  const activa = thread.activa ?? conv;
  const convPorId = thread.convPorId;

  // Live agent-channel conversation. Agent replies always go to this channel:
  // the bot channel is a separate registry the console never writes into
  // (legacy docs without subcanal count as 'agente'). Map preserves the
  // updatedAt-desc order of the thread, so the first match is the freshest.
  const activaAgente = useMemo(
    () =>
      [...convPorId.values()].find(
        (cv) => (cv.data.subcanal ?? 'agente') === 'agente' && cv.data.estado !== 'resolved',
      ) ?? null,
    [convPorId],
  );
  // Resolve targets the live agent conversation; with only a live bot doc it
  // lets the console close that one (registry hygiene).
  const convResolver = activaAgente ?? (activa.data.estado !== 'resolved' ? activa : null);
  // "Waiting on customer" only applies to agent-attended conversations (never
  // the bot registry): toggles open <-> pending on the live one.
  const convEspera =
    convResolver && (convResolver.data.estado === 'open' || convResolver.data.estado === 'pending')
      ? convResolver
      : null;
  const esperando = convEspera?.data.estado === 'pending';

  // Visor de adjuntos: galería con las imágenes y PDFs del hilo cargado.
  const galeria = useMemo<VisorItem[]>(
    () =>
      filas.flatMap((f) =>
        (f.msg.data.adjuntos ?? [])
          .filter((a) => a.url && (a.tipo === 'imagen' || (a.tipo === 'archivo' && esPdf(a))))
          .map((a) => ({
            url: a.url!,
            nombre: a.nombre ?? 'archivo',
            esPdf: a.tipo !== 'imagen',
          })),
      ),
    [filas],
  );
  const [visorIdx, setVisorIdx] = useState<number | null>(null);
  const abrirVisor = (url: string) => {
    const i = galeria.findIndex((g) => g.url === url);
    if (i >= 0) setVisorIdx(i);
  };

  const [tab, setTab] = useState<'responder' | 'nota'>('responder');
  const [draft, setDraft] = useState('');
  const [showConvert, setShowConvert] = useState(false);
  const [showAsignar, setShowAsignar] = useState(false);
  const [showResolve, setShowResolve] = useState(false);
  const [verTicketId, setVerTicketId] = useState<string | null>(null);
  // Mounted on first use and then only hidden, so a half-written question survives switching tabs.
  const threadKey = threadKeyOf(conv.data);
  const chatKey = threadKey ?? conv.id;
  const [investigacionAbierta, setInvestigacionAbierta] = useState(
    () => !!investigacionId || recallInvestigationPanel(chatKey) !== null,
  );
  const [investigarVisible, setInvestigarVisible] = useState(
    () => !!investigacionId || (recallInvestigationPanel(chatKey)?.open ?? false),
  );
  // Below this there isn't room for both, so the panel covers the chat until it's closed.
  const investigarAlLado = useMediaQuery('(min-width: 1280px)');
  const raizRef = useRef<HTMLDivElement>(null);
  // With the panel open the header is short on room, and the contact's name matters more.
  const pildora =
    'flex h-10 items-center gap-2 rounded-full border-black/20 px-1.5 text-[14px] font-medium text-chat-name hover:bg-black/5 @lg:border @lg:px-4';
  // Los textos salen según el ancho del encabezado, no de la pantalla: el nombre del contacto va primero.
  const etiquetaBoton = 'hidden @2xl:inline';
  const [investigacionRequest, setInvestigacionRequest] = useState<InvestigationRequest | null>(
    investigacionId ? { nonce: 0, id: investigacionId } : null,
  );
  const [paneInvestigar, setPaneInvestigar] = useState<InvestigationPane>(null);
  const investigacionesActivas = useActiveInvestigations(threadKey);
  // An investigation that finished out of the agent's sight leaves a mark until they see the list or a report.
  const [resultadoNuevo, setResultadoNuevo] = useState(false);
  const activasAntes = useRef(0);
  useEffect(() => {
    const aLaVista = investigarVisible && paneInvestigar !== 'new';
    if (aLaVista) setResultadoNuevo(false);
    else if (activasAntes.current > 0 && investigacionesActivas === 0) setResultadoNuevo(true);
    activasAntes.current = investigacionesActivas;
  }, [investigacionesActivas, investigarVisible, paneInvestigar]);
  const abrirInvestigaciones = useCallback((target: Omit<InvestigationRequest, 'nonce'> = {}) => {
    setInvestigacionRequest({ ...target, nonce: Date.now() });
    // Set here too, or the panel opening on its previous view would count as having seen the result.
    setPaneInvestigar(target.id ? { id: target.id } : target.list ? null : 'new');
    setInvestigacionAbierta(true);
    setInvestigarVisible(true);
  }, []);
  const atencionInvestigar = investigacionesActivas > 0 ? 'working' : resultadoNuevo ? 'result' : null;
  useEffect(() => {
    if (investigacionAbierta) rememberInvestigationPanel(chatKey, { open: investigarVisible });
  }, [chatKey, investigacionAbierta, investigarVisible]);
  // Before painting: otherwise both panels show for one frame.
  useLayoutEffect(() => {
    onInvestigarChange?.(investigarVisible);
    return () => onInvestigarChange?.(false);
  }, [investigarVisible, onInvestigarChange]);
  const [subiendo, setSubiendo] = useState(false);
  const [enElFondo, setEnElFondo] = useState(true);
  const [replyTo, setReplyTo] = useState<{
    messageId: string;
    texto: string;
    senderNombre: string;
  } | null>(null);
  // `convId_msgId`: the automatic messages have the same id in every conversation of the thread.
  const [menuMsg, setMenuMsg] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ convId: string; msgId: string; texto: string } | null>(
    null,
  );
  // WhatsApp-style emoji picker in the composer.
  const [showEmoji, setShowEmoji] = useState(false);

  // WhatsApp-style staged attachment: pick → preview + caption → send as one message.
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const attachErrorTimer = useRef<number | null>(null);
  const pendingFileUrl = useMemo(
    () =>
      pendingFile && pendingFile.type.startsWith('image/')
        ? URL.createObjectURL(pendingFile)
        : null,
    [pendingFile],
  );
  useEffect(
    () => () => {
      if (pendingFileUrl) URL.revokeObjectURL(pendingFileUrl);
    },
    [pendingFileUrl],
  );
  useEffect(
    () => () => {
      if (attachErrorTimer.current) window.clearTimeout(attachErrorTimer.current);
    },
    [],
  );

  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const cajaRef = useRef<HTMLElement>(null);
  // WhatsApp-style auto-grow: the textarea tracks its content height
  // (the CSS max-height caps it; beyond that it scrolls).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!draft) {
      // Empty: let CSS size it naturally (measuring at mount can freeze
      // fallback-font metrics before the webfont loads).
      el.style.height = '';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }, [draft, tab]);
  const bodyRef = useRef<HTMLDivElement>(null);
  const ajusteScroll = useRef<number | null>(null);
  const enElFondoRef = useRef(true);
  /** The thread's height at the last check: a scroll event in the middle of a resize isn't the user moving. */
  const altoRef = useRef(0);
  const hayMasRef = useRef(hayMas);
  useEffect(() => {
    hayMasRef.current = hayMas;
  }, [hayMas]);

  const nombre = grupo ? (c.groupName ?? c.clientNombre ?? 'Equipo') : (c.contactNombre ?? '—');

  function cargarAnteriores() {
    const el = bodyRef.current;
    if (!el || cargando || !hayMas) return;
    ajusteScroll.current = el.scrollHeight;
    void loadOlder();
  }

  // Al prepender páginas, preservar la posición de lectura. Layout effect:
  // corre antes del paint, así el ajuste no se ve como un brinco.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (el && ajusteScroll.current !== null) {
      el.scrollTop += el.scrollHeight - ajusteScroll.current;
      ajusteScroll.current = null;
    }
  }, [filas.length]);

  // Mientras estás al fondo: mantener anclado ahí y rellenar con historial si el
  // contenido no desborda (para dar contexto y permitir el scroll hacia atrás).
  // `[&>*:first-child]:mt-auto` empuja el contenido corto hacia abajo (WhatsApp).
  // Layout effect: al entrar al chat los mensajes aparecen YA anclados al fondo.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    if (!el || cargando || filas.length === 0 || ajusteScroll.current !== null) return;
    if (!enElFondoRef.current) return;
    el.scrollTop = el.scrollHeight;
    if (hayMas && el.scrollHeight <= el.clientHeight + 8) {
      void loadOlder();
    } else {
      // Re-anclar tras cargar imágenes (cambian el alto).
      setTimeout(() => {
        const e = bodyRef.current;
        if (e && enElFondoRef.current) e.scrollTop = e.scrollHeight;
      }, 250);
    }
  }, [filas.length, hayMas, cargando, loadOlder]);

  // The thread shrinks when the message box grows (lines, emojis, a file) and reflows when a
  // side panel opens: stay at the bottom if it was there.
  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;
    const bajar = () => {
      altoRef.current = el.clientHeight;
      if (enElFondoRef.current) el.scrollTop = el.scrollHeight;
    };
    const ro = new ResizeObserver(bajar);
    ro.observe(el);
    // Images take their height when they load ('load' doesn't bubble, hence the capture).
    el.addEventListener('load', bajar, true);
    return () => {
      ro.disconnect();
      el.removeEventListener('load', bajar, true);
    };
  }, []);

  function onScrollBody(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    const desborda = el.scrollHeight > el.clientHeight + 8;
    if (desborda && el.scrollTop < 80 && hayMas && !cargando) cargarAnteriores();
    const cerca = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    if (cerca !== enElFondoRef.current && (cerca || el.clientHeight === altoRef.current)) {
      enElFondoRef.current = cerca;
      setEnElFondo(cerca);
    }
  }

  function irAlFondo() {
    const el = bodyRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }

  /** Re-ancla al fondo (al enviar): baja ya y deja que el mensaje nuevo también baje. */
  function anclarAlFondo() {
    enElFondoRef.current = true;
    setEnElFondo(true);
    requestAnimationFrame(irAlFondo);
  }

  // Subir el hilo hasta una conversación anterior (desde el panel de contexto).
  const refrescarConversacion = thread.refrescarConversacion;
  useImperativeHandle(
    ref,
    () => {
      const irA = async (convId: string) => {
        const find = () =>
          bodyRef.current?.querySelector<HTMLElement>(`[data-convid="${CSS.escape(convId)}"]`);
        for (let i = 0; i < 60; i++) {
          const el = find();
          const body = bodyRef.current;
          if (el && body) {
            // Dejar aire entre el inicio de la conversación y el header (no pegado al borde).
            const top = el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
            body.scrollTo({ top: Math.max(0, top - 72), behavior: 'smooth' });
            // Resaltar dónde inicia la conversación (la primera burbuja) para no perderse.
            const target = el.querySelector<HTMLElement>('[data-msgid]') ?? el;
            target.classList.add('ring-2', 'ring-navy');
            window.setTimeout(() => target.classList.remove('ring-2', 'ring-navy'), 1800);
            return;
          }
          if (!hayMasRef.current) return;
          await loadOlder();
          // dar tiempo a React a re-renderizar y commitear el DOM antes de reintentar.
          await new Promise((r) => setTimeout(r, 60));
        }
      };
      return {
        scrollToConversation(convId: string) {
          void irA(convId);
        },
        async refrescarYVer(convId: string) {
          await refrescarConversacion(convId);
          await new Promise((r) => setTimeout(r, 80)); // dejar commitear el DOM
          await irA(convId);
        },
        abrirInvestigaciones() {
          abrirInvestigaciones({ list: true });
        },
      };
    },
    [loadOlder, refrescarConversacion, abrirInvestigaciones],
  );

  /** Scroll al mensaje citado de un reply (carga páginas si hace falta) + resaltado. */
  async function irAMensaje(messageId: string) {
    const find = () =>
      bodyRef.current?.querySelector<HTMLElement>(`[data-msgid="${CSS.escape(messageId)}"]`);
    for (let i = 0; i < 60; i++) {
      const el = find();
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.add('ring-2', 'ring-navy');
        window.setTimeout(() => el.classList.remove('ring-2', 'ring-navy'), 1600);
        return;
      }
      if (!hayMasRef.current) return;
      await loadOlder();
      await new Promise((r) => setTimeout(r, 60));
    }
  }

  /** Conversación destino para escribir: activa si sigue abierta, o una nueva. */
  async function convDestino(): Promise<Row<Conversation> | null> {
    if (grupo) {
      // Segmento activo del grupo; si el actual está resuelto, se abre uno nuevo
      // (el anterior queda con su cierre en el historial).
      if (activa.data.estado !== 'resolved') return activa;
      const id = await ensureAgentGroupConversation(activa);
      return { id, data: { ...activa.data, estado: 'open' } };
    }
    if (!c.contactId || !agent) return null;
    if (activaAgente) return activaAgente;
    const targetId = await ensureAgentConversation({
      contactId: c.contactId,
      contactNombre: c.contactNombre,
      siteId: c.siteId,
      clientId: c.clientId,
      clientNombre: c.clientNombre,
      uid: agent.uid,
      nombreAgente: agent.perfil?.nombre ?? 'Agente',
    });
    return { id: targetId, data: { ...c, estado: 'open', subcanal: 'agente' } };
  }

  /** Empezar a responder un mensaje concreto (cita + foco en el input). */
  function responderA(r: { messageId: string; texto: string; senderNombre: string }) {
    setReplyTo(r);
    setEditando(null);
    setTab('responder');
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  /** Empezar a editar un mensaje propio (rellena el input). */
  function editarMensaje(convId: string, msgId: string, texto: string) {
    setEditando({ convId, msgId, texto });
    setReplyTo(null);
    setTab('responder');
    setDraft(texto);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  async function enviar() {
    setShowEmoji(false);
    const texto = draft.trim();
    if (!agent) return;
    // Modo edición: actualiza el mensaje (guarda la versión anterior).
    if (editando) {
      if (!texto) return;
      if (texto !== editando.texto) {
        await agentEditMessage(editando.convId, editando.msgId, texto, editando.texto);
      }
      setEditando(null);
      setDraft('');
      return;
    }
    if (pendingFile && tab === 'responder') {
      // Attachment + caption go out together as a single message.
      if (subiendo) return;
      setSubiendo(true);
      anclarAlFondo();
      try {
        const nombreChat = agent.perfil?.nombreChat ?? agent.perfil?.nombre ?? 'Soporte';
        const target = await convDestino();
        if (!target) return;
        await agentSendAttachment(target, agent.uid, nombreChat, pendingFile, texto);
        setDraft('');
        setPendingFile(null);
        setReplyTo(null);
      } finally {
        setSubiendo(false);
      }
      return;
    }
    if (!texto) return;
    setDraft('');
    const cita = tab === 'responder' ? replyTo : null;
    setReplyTo(null);
    anclarAlFondo();
    const nombreChat = agent.perfil?.nombreChat ?? agent.perfil?.nombre ?? 'Soporte';
    // Internal notes annotate the viewed conversation (even a bot/resolved one);
    // replies always route to the agent channel via convDestino.
    const target = tab === 'nota' ? activa : await convDestino();
    if (!target) return;
    await agentSendMessage(target, agent.uid, nombreChat, texto, tab === 'nota', cita);
  }

  /** Inserts an emoji at the caret position, keeping focus in the textarea. */
  function insertEmoji(emoji: string) {
    const el = inputRef.current;
    const focused = el && document.activeElement === el;
    const start = focused ? (el.selectionStart ?? draft.length) : draft.length;
    const end = focused ? (el.selectionEnd ?? draft.length) : draft.length;
    setDraft(draft.slice(0, start) + emoji + draft.slice(end));
    el?.focus();
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  function flashAttachError(msg: string) {
    setAttachError(msg);
    if (attachErrorTimer.current) window.clearTimeout(attachErrorTimer.current);
    attachErrorTimer.current = window.setTimeout(() => setAttachError(null), 4000);
  }

  /** Tipos aceptados (mismo criterio que el `accept` del selector y storage.rules).
   *  El drag & drop no pasa por `accept`, así que acá validamos explícitamente. */
  function tipoPermitido(file: File): boolean {
    return (
      /^(image|video|text)\//.test(file.type) ||
      file.type === 'application/pdf' ||
      /(word|document|sheet|excel|officedocument|ms-excel)/.test(file.type) ||
      /\.(pdf|docx?|txt|xlsx?|csv)$/i.test(file.name)
    );
  }

  /** Valida (tipo + tamaño) y deja el archivo listo para enviar con caption.
   *  Lo usan el selector de archivos y el drag & drop. */
  function stageFile(file: File | null | undefined) {
    if (!file) return;
    if (!tipoPermitido(file)) {
      flashAttachError(idioma === 'es' ? 'Tipo de archivo no permitido' : 'File type not allowed');
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      flashAttachError(idioma === 'es' ? 'El archivo supera los 25 MB' : 'File exceeds 25 MB');
      return;
    }
    setAttachError(null);
    // Stage it (replacing any previous pick); it is sent from enviar() with the caption.
    setPendingFile(file);
    inputRef.current?.focus();
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    stageFile(file);
  }

  // --- Drag & drop: overlay "soltá aquí" que alimenta el mismo flujo staged.
  //     Solo en la pestaña "Responder" (los adjuntos van a la conversación, no a notas).
  function onDragOverConv(e: React.DragEvent) {
    if (tab !== 'responder' || editando) return;
    if (![...(e.dataTransfer?.types ?? [])].includes('Files')) return;
    e.preventDefault();
    setDragging(true);
  }
  function onDropConv(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (tab === 'responder' && !editando) stageFile(e.dataTransfer?.files?.[0]);
  }

  async function asignar(uid: string, nombreAgente: string, foto?: string) {
    setShowAsignar(false);
    // Assignment targets the agent channel when it exists; it never converts a
    // bot conversation (the bot keeps attending its channel until handoff).
    await updateConversation((activaAgente ?? activa).id, {
      asignadoA: uid,
      asignadoNombre: nombreAgente,
      asignadoFoto: foto ?? null,
    });
  }

  return (
    <div ref={raizRef} className={`relative flex h-full ${investigarVisible && investigarAlLado ? 'chat-split' : ''}`}>
      <div
        className="relative flex h-full min-w-0 flex-1 flex-col font-chat"
        onDragEnter={onDragOverConv}
        onDragOver={onDragOverConv}
      >
        {dragging && (
          <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-navy/60 p-4"
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={() => setDragging(false)}
            onDrop={onDropConv}
          >
            <div className="pointer-events-none flex flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-white/75 bg-white/10 px-8 py-6 text-center text-white">
              <span className="msr text-[36px]">upload_file</span>
              <div className="text-[14px] font-semibold leading-snug">
                {idioma === 'es' ? 'Soltá el archivo para adjuntarlo' : 'Drop the file to attach it'}
              </div>
            </div>
          </div>
        )}
        {/* PWA standalone: franja blanca tras el status bar del teléfono (el header
            no queda debajo). Con status bar 'default' mide 0; es solo respaldo. */}
        {/* Plum status-bar strip: iOS renders white clock text over it. */}
        <div className="md:hidden flex-none bg-navy-deep h-[env(safe-area-inset-top)]" />
        <header
          className={`@container ${showAsignar ? 'relative z-20' : ''} flex items-center gap-0.5 px-3 sm:px-4 py-2.5 bg-white border-b border-warm-border`}
        >
          {onBack && (
            <button
              onClick={onBack}
              className="md:hidden -ml-1 p-1 text-warm-gray hover:text-ink flex-none"
              aria-label="Volver"
            >
              <span className="msr text-[22px]">arrow_back</span>
            </button>
          )}
          <div className="h-9 w-9 rounded-full bg-cream-3 flex items-center justify-center text-[11px] font-bold text-ink-2 flex-none">
            {grupo ? <span className="msr text-[18px]">groups</span> : iniciales(nombre)}
          </div>
          <div className="ml-1.5 flex-1 min-w-0 sm:ml-1">
            <div className="text-[13.5px] font-bold truncate">{nombre}</div>
            <div className="text-[11px] text-warm-gray truncate">
              {grupo
                ? Object.values(c.participantesInfo ?? {})
                    .map((p) => firstName(p.nombre))
                    .join(', ')
                : `${c.clientNombre ?? ''}${(activaAgente ?? activa).data.asignadoNombre ? ` · ${(activaAgente ?? activa).data.asignadoNombre}` : ''}`}
            </div>
          </div>
          <button
            onClick={() => setShowConvert(true)}
            aria-label={t('inbox.convertirTicket')}
            title={t('inbox.convertirTicket')}
            className={`${pildora} flex-none`}
          >
            <span className="msr text-[21px]">confirmation_number</span>
            <span className={etiquetaBoton}>{t('inbox.convertirTicket')}</span>
          </button>
          <div className="relative">
            {/* Asignada: el botón muestra al agente (avatar/inicial + nombre);
                sin asignar conserva el "Asignar" genérico. Siempre abre el menú. */}
            <button
              onClick={() => setShowAsignar(!showAsignar)}
              title={(activaAgente ?? activa).data.asignadoNombre ?? t('inbox.asignar')}
              aria-haspopup="menu"
              aria-expanded={showAsignar}
              className={`${pildora} flex-none`}
            >
              {(activaAgente ?? activa).data.asignadoNombre ? (
                <>
                  {(activaAgente ?? activa).data.asignadoFoto ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={(activaAgente ?? activa).data.asignadoFoto!}
                      alt=""
                      className="h-6 w-6 rounded-full object-cover -ml-1"
                    />
                  ) : (
                    <span className="h-6 w-6 rounded-full bg-navy text-white text-[10px] font-bold flex items-center justify-center -ml-1">
                      {iniciales((activaAgente ?? activa).data.asignadoNombre!)}
                    </span>
                  )}
                  <span className="hidden max-w-24 truncate @lg:inline">
                    {(activaAgente ?? activa).data.asignadoNombre!.split(' ')[0]}
                  </span>
                </>
              ) : (
                <>
                  <span className="msr text-[21px]">person_add</span>
                  <span className="hidden @lg:inline">{t('inbox.asignar')}</span>
                </>
              )}
              <span aria-hidden className="-mx-1 hidden @lg:flex">
                <span className="msr text-[20px]">arrow_drop_down</span>
              </span>
            </button>
            {showAsignar && (
              <div className="absolute right-0 top-full mt-1 bg-white border border-warm-border rounded-lg shadow-raised z-20 w-48 py-1">
                {team
                  .filter((m) => m.data.activo)
                  .map((m) => (
                    <button
                      key={m.id}
                      onClick={() => asignar(m.id, m.data.nombre, m.data.fotoUrl)}
                      className="w-full text-left px-3 py-2 text-[12.5px] hover:bg-cream-1 flex items-center gap-2"
                    >
                      <span className="h-6 w-6 rounded-full bg-cream-3 text-[9px] font-bold flex items-center justify-center">
                        {iniciales(m.data.nombre)}
                      </span>
                      <span className="flex-1 truncate">{m.data.nombre}</span>
                      {(activaAgente ?? activa).data.asignadoA === m.id && (
                        <span className="msr text-[15px] text-ok">check</span>
                      )}
                    </button>
                  ))}
              </div>
            )}
          </div>
          {convEspera && (
            <button
              onClick={() => setWaitingOnCustomer(convEspera.id, !esperando)}
              title={t(esperando ? 'inbox.esperandoQuitar' : 'inbox.esperandoMarcar')}
              aria-pressed={esperando}
              className={`h-10 rounded-full flex items-center justify-center gap-1.5 flex-none ${
                esperando
                  ? 'px-1.5 @lg:px-3.5 bg-warn-bg text-warn-dark text-[13px] font-medium'
                  : 'w-9 text-chat-name hover:bg-black/5 @lg:w-10'
              }`}
            >
              <span className="msr text-[23px]">{esperando ? 'hourglass_top' : 'hourglass_empty'}</span>
              {esperando && <span className="hidden @min-[780px]:inline">{t('inbox.esperando')}</span>}
            </button>
          )}
          {convResolver && (
            <button
              onClick={() => setShowResolve(true)}
              title={t('inbox.resolver')}
              className="h-10 w-9 @lg:w-10 rounded-full flex items-center justify-center text-chat-name hover:bg-black/5 flex-none"
            >
              <span className="msr text-[23px]">check_circle</span>
            </button>
          )}
          {onOpenContext && (
            <button
              onClick={onOpenContext}
              title="Información"
              className="lg:hidden h-10 w-9 @lg:w-10 rounded-full flex items-center justify-center text-chat-name hover:bg-black/5 flex-none"
            >
              <span className="msr text-[23px]">info</span>
            </button>
          )}
          {/* Escritorio: colapsar/mostrar el panel de contexto (persistido en el inbox). */}
          {onToggleCtx && (
            <button
              onClick={() => {
                setInvestigarVisible(false);
                onToggleCtx();
              }}
              title={ctxColapsado ? 'Mostrar panel de información' : 'Ocultar panel de información'}
              aria-pressed={ctxColapsado}
              className="hidden lg:flex h-10 w-10 rounded-full items-center justify-center text-chat-name hover:bg-black/5 flex-none"
            >
              <span className="msr text-[23px]">
                {ctxColapsado ? 'right_panel_open' : 'right_panel_close'}
              </span>
            </button>
          )}
        </header>

        {/* The background runs behind the message box too, which floats over it. */}
        <div className="chat-doodle-bg flex min-h-0 flex-1 flex-col">
        {/* It goes on 30px behind the message box, so messages slide under its rounded corners. */}
        <div className="relative isolate -mb-[30px] flex-1 min-h-0">
          <div
            ref={bodyRef}
            onScroll={onScrollBody}
            onClick={() => setMenuMsg(null)}
            className="chat-thread absolute inset-0 overflow-y-auto px-5 py-4 flex flex-col gap-2.5 [&>*:first-child]:mt-auto after:h-5 after:flex-none after:content-['']"
          >
            {/* Skeleton del primer load: burbujas fantasma en vez del brinco. */}
            {!listo && (
              <div className="flex flex-col gap-2.5" aria-hidden>
                <div className="h-11 w-[46%] rounded-xl bg-white/70 animate-pulse" />
                <div className="h-11 w-[32%] rounded-xl bg-[#D9FDD3]/60 animate-pulse self-end" />
                <div className="h-11 w-[54%] rounded-xl bg-white/70 animate-pulse" />
                <div className="h-11 w-[38%] rounded-xl bg-[#D9FDD3]/60 animate-pulse self-end" />
              </div>
            )}
            {listo && cargando && (
              <div className="self-center text-[11px] text-warm-gray-2 py-1 animate-pulse">···</div>
            )}
            {filas.flatMap((f, i) => {
              const prev = filas[i - 1];
              const next = filas[i + 1];
              const primeraFila = i === 0;
              // Grupo y directa son hilos segmentados: separadores por límite de
              // conversación en ambos.
              const cambioConv = !!prev && prev.convId !== f.convId;
              const finDeConv = !next || next.convId !== f.convId;
              const convActual = convPorId.get(f.convId);
              const dataConvId = primeraFila || cambioConv ? f.convId : undefined;
              const md = f.msg.data;
              // Mensajes de sistema de resolución viejos: se ocultan (el marcador
              // ahora se deriva del estado, sin duplicar).
              const esResueltaSistema =
                md.tipoContenido === 'sistema' &&
                /^(Conversación resuelta|Conversation resolved)/.test(md.texto ?? '');
              const nodes: React.ReactNode[] = [];

              if (md.tipoContenido === 'csat') {
                nodes.push(
                  <CsatIndicator
                    key={`${f.convId}_${f.msg.id}`}
                    convId={f.convId}
                    idioma={idioma}
                    dataConvId={dataConvId}
                  />,
                );
              } else if (esResueltaSistema) {
                // Se oculta el mensaje pero se conserva el ancla para scrollToConversation.
                if (dataConvId) {
                  nodes.push(<div key={`anchor_${f.msg.id}`} data-convid={dataConvId} className="h-0" />);
                }
              } else {
                nodes.push(
                  <Burbuja
                    key={`${f.convId}_${f.msg.id}`}
                    m={md}
                    msgId={f.msg.id}
                    continua={
                      !!prev &&
                      !cambioConv &&
                      esBurbuja(prev.msg.data) &&
                      prev.msg.data.sender.tipo === md.sender.tipo &&
                      prev.msg.data.sender.id === md.sender.id
                    }
                    idioma={idioma}
                    visto={vistos.has(f.msg.id)}
                    grupo={grupo}
                    dataConvId={dataConvId}
                    selfId={agent?.uid ?? ''}
                    menuAbierto={menuMsg === `${f.convId}_${f.msg.id}`}
                    onMenu={() =>
                      setMenuMsg((prev) =>
                        prev === `${f.convId}_${f.msg.id}` ? null : `${f.convId}_${f.msg.id}`,
                      )
                    }
                    onReaccion={(emoji) =>
                      agent && toggleReaction(f.convId, f.msg.id, emoji, agent.uid, md.reacciones)
                    }
                    onVerTicket={setVerTicketId}
                    onIrMensaje={irAMensaje}
                    onResponder={responderA}
                    onInvestigar={() => abrirInvestigaciones({ ref: { conversationId: f.convId, messageId: f.msg.id } })}
                    onEditar={() => editarMensaje(f.convId, f.msg.id, md.texto)}
                    onAbrirAdjunto={abrirVisor}
                    onVerConvBot={
                      md.botConvRef && onOpenConversation
                        ? () => onOpenConversation(md.botConvRef!)
                        : undefined
                    }
                  />,
                );
              }

              // Marcador al final de una conversación cerrada — se muestra al
              // instante (derivado del estado). Un segmento escalado al agente
              // se marca distinto de uno resuelto.
              if (finDeConv && convActual?.data.estado === 'resolved') {
                const escalada = Boolean(convActual.data.escaladoA);
                const cat = convActual.data.categoria
                  ? categoryLabel(convActual.data.categoria, idioma)
                  : '';
                nodes.push(
                  <div key={`res_${f.convId}_${f.msg.id}`} className="self-stretch my-1 flex justify-center">
                    {escalada ? (
                      <span className="inline-flex items-center gap-1.5 text-[10px] tracking-wide rounded-full px-3 py-1 bg-ai-bg text-ai">
                        <span className="msr text-[13px]">support_agent</span>
                        {t('inbox.convEscalada')}
                      </span>
                    ) : (
                      <MarcaResuelta texto={[t('inbox.convResuelta'), cat].filter(Boolean).join(' · ')} />
                    )}
                  </div>,
                );
              }
              return nodes;
            })}
          </div>

          {!enElFondo && filas.length > 0 && (
            <button
              onClick={irAlFondo}
              title={t('inbox.irAlFinal')}
              aria-label={t('inbox.irAlFinal')}
              className="absolute right-4 bottom-[46px] z-10 h-10 w-10 rounded-full bg-navy text-white shadow-raised flex items-center justify-center hover:bg-navy-light transition-colors"
            >
              <span className="msr text-[22px]">arrow_downward</span>
            </button>
          )}
        </div>

        <footer ref={cajaRef} className="relative px-3 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {showEmoji && (
            <EmojiPicker
              idioma={idioma}
              textos={{ buscar: t('emoji.buscar'), recientes: t('emoji.recientes'), vacio: t('emoji.vacio') }}
              ancla={cajaRef}
              onPick={insertEmoji}
              onClose={() => setShowEmoji(false)}
            />
          )}
          <div
            className={`rounded-[26px] px-3 pb-2 pt-3 shadow-[0_1px_3px_rgba(11,20,26,0.14)] ${
              tab === 'nota' ? 'bg-gold-bg ring-1 ring-gold' : 'bg-white'
            }`}
          >
          {replyTo && tab === 'responder' && !editando && (
            <div className="flex items-start gap-2 mb-2 rounded-lg bg-cream-1 border-l-2 border-navy px-2.5 py-1.5">
              <div className="flex-1 min-w-0">
                <div className="text-[10.5px] font-bold text-navy">{replyTo.senderNombre}</div>
                <div className="text-[11.5px] text-warm-gray truncate">{replyTo.texto}</div>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="flex-none text-warm-gray hover:text-ink"
                aria-label="Cancelar"
              >
                <span className="msr text-[16px]">close</span>
              </button>
            </div>
          )}
          {editando && (
            <div className="flex items-center gap-2 mb-2 rounded-lg bg-cream-1 border-l-2 border-navy px-2.5 py-1.5">
              <span className="msr text-[15px] text-navy flex-none">edit</span>
              <div className="text-[11.5px] font-semibold text-navy flex-1">Editando mensaje</div>
              <button
                type="button"
                onClick={() => {
                  setEditando(null);
                  setDraft('');
                }}
                className="flex-none text-warm-gray hover:text-ink"
                aria-label="Cancelar"
              >
                <span className="msr text-[16px]">close</span>
              </button>
            </div>
          )}
          {pendingFile && tab === 'responder' && !editando && (
            <div className="flex items-center gap-2.5 mb-2 rounded-lg bg-cream-1 border border-warm-border px-2.5 py-2">
              {pendingFileUrl ? (
                <img
                  src={pendingFileUrl}
                  alt=""
                  className="h-10 w-10 rounded-lg object-cover flex-none border border-warm-border"
                />
              ) : (
                <span className="msr !flex text-[20px] text-navy flex-none h-10 w-10 rounded-lg bg-white border border-warm-border items-center justify-center">
                  {pendingFile.type.startsWith('video/') ? 'movie' : 'description'}
                </span>
              )}
              <div className="flex-1 min-w-0">
                <div className="text-[11.5px] font-semibold text-ink truncate">
                  {pendingFile.name}
                </div>
                <div className="text-[10.5px] text-warm-gray">{formatBytes(pendingFile.size)}</div>
              </div>
              <button
                type="button"
                onClick={() => setPendingFile(null)}
                disabled={subiendo}
                className="flex-none text-warm-gray hover:text-ink disabled:opacity-40"
                aria-label="Quitar adjunto"
              >
                <span className="msr text-[16px]">close</span>
              </button>
            </div>
          )}
          {attachError && <div className="text-[11px] text-danger mb-1.5">{attachError}</div>}
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Touch devices: Enter inserts a newline; sending is the button
                // (WhatsApp behavior). Desktop keeps Enter=send.
                if (
                  e.key === 'Enter' &&
                  !e.shiftKey &&
                  !window.matchMedia('(hover: none)').matches
                ) {
                  e.preventDefault();
                  enviar();
                }
              }}
              placeholder={
                pendingFile && tab === 'responder' && !editando
                  ? idioma === 'es'
                    ? 'Agregá un comentario…'
                    : 'Add a caption…'
                  : tab === 'nota'
                    ? t('inbox.placeholderNota')
                    : esSm
                      ? t('inbox.placeholderRespuesta', { nombre: firstName(nombre) })
                      : t('inbox.placeholderRespuestaCorta')
              }
              className="block w-full bg-transparent resize-none outline-none text-[14.5px] leading-[22px] px-2 min-h-[22px] max-h-40 overflow-y-auto placeholder:text-warm-gray"
            />
            <div className="mt-2 flex items-center gap-1">
              {tab === 'responder' && (
                <>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={subiendo}
                    title={t('inbox.adjuntar')}
                    aria-label={t('inbox.adjuntar')}
                    className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-ink hover:bg-black/5 disabled:opacity-40 transition-colors"
                  >
                    <span className="msr text-[24px]">add</span>
                  </button>
                  <input
                    ref={fileRef}
                    type="file"
                    hidden
                    accept="image/*,video/*,.pdf,.doc,.docx,.txt,.xlsx,.xls,.csv"
                    onChange={onFile}
                  />
                </>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setShowEmoji((v) => !v)}
                title="Emoji"
                aria-label="Emoji"
                className={`flex h-9 w-9 flex-none items-center justify-center rounded-full hover:bg-black/5 transition-colors ${
                  showEmoji ? 'bg-black/5 text-navy' : 'text-ink'
                }`}
              >
                <span className="msr text-[23px]">mood</span>
              </button>
              <ModoRespuesta modo={tab} onModo={setTab} />
              <div className="flex-1" />
              <button
                type="button"
                onClick={() => abrirInvestigaciones()}
                aria-label={t('inv.nueva')}
                title={t('inv.nueva')}
                className="relative flex flex-none items-center h-9 gap-1.5 rounded-full border border-claude bg-claude-bg px-3 text-[12.5px] font-semibold text-claude-dark hover:bg-claude/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-claude-dark"
              >
                <span className="msr text-[16px]">troubleshoot</span>
                <span className={investigarVisible ? 'hidden' : 'hidden sm:inline'}>{t('inv.tab')}</span>
                {atencionInvestigar && (
                  <span
                    role="status"
                    aria-label={t(atencionInvestigar === 'working' ? 'inv.tabTrabajando' : 'inv.tabResultado')}
                    title={t(atencionInvestigar === 'working' ? 'inv.tabTrabajando' : 'inv.tabResultado')}
                    className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border-2 border-white ${
                      atencionInvestigar === 'working' ? 'bg-claude-dark motion-safe:animate-pulse' : 'bg-gold'
                    }`}
                  />
                )}
              </button>
              <button
                type="button"
                onClick={enviar}
                disabled={
                  (!draft.trim() && !(pendingFile && tab === 'responder' && !editando)) || subiendo
                }
                aria-label={editando ? 'Guardar' : t('inbox.enviar')}
                title={editando ? 'Guardar' : `${t('inbox.enviar')} (${t('inbox.hintEnter')})`}
                className="ml-1 flex h-9 w-9 flex-none items-center justify-center rounded-full bg-navy text-white disabled:opacity-40 hover:bg-navy-light"
              >
                <span className={`msr text-[19px] ${subiendo ? 'animate-spin' : ''}`}>
                  {subiendo ? 'progress_activity' : editando ? 'check' : 'send'}
                </span>
              </button>
            </div>
          </div>
        </footer>
        </div>

        {showConvert && <ConvertTicketModal conv={activa} onClose={() => setShowConvert(false)} />}
        {showResolve && convResolver && (
          <ResolveModal convId={convResolver.id} onClose={() => setShowResolve(false)} />
        )}
        {visorIdx !== null && galeria[visorIdx] && (
          <VisorAdjuntos
            items={galeria}
            idx={visorIdx}
            onIdx={setVisorIdx}
            onClose={() => setVisorIdx(null)}
          />
        )}
        {verTicketId && (
          <TicketDetailModal ticketId={verTicketId} onClose={() => setVerTicketId(null)} />
        )}
      </div>
      {investigacionAbierta && (
        <>
          {investigarVisible && investigarAlLado && (
            <ResizeHandle
              onStart={(e) => anchoPanel.startDrag(e, -1, (raizRef.current?.clientWidth ?? 0) - CHAT_MIN_WIDTH - 10)}
              onReset={anchoPanel.reset}
            />
          )}
          {/* Stays mounted while closed, so a half-written question isn't lost. */}
          <aside
            aria-label={t('inv.tab')}
            style={investigarAlLado ? { width: anchoPanel.width, maxWidth: `calc(100% - ${CHAT_MIN_WIDTH + 10}px)` } : undefined}
            className={
              !investigarVisible
                ? 'hidden'
                : investigarAlLado
                  ? 'flex h-full flex-none flex-col bg-white'
                  : 'absolute inset-0 z-20 flex flex-col bg-white'
            }
          >
            {!investigarAlLado && <div className="flex-none bg-navy-deep h-[env(safe-area-inset-top)] md:hidden" />}
            <div className="flex flex-none items-center gap-2 px-3 pb-2 pt-3">
              <button
                onClick={() => setInvestigarVisible(false)}
                aria-label={t('inv.cerrarPanel')}
                title={t('inv.cerrarPanel')}
                className="flex h-10 w-10 flex-none items-center justify-center rounded-full text-chat-name hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-navy"
              >
                <span aria-hidden className="msr text-[20px]">keyboard_double_arrow_right</span>
              </button>
              <h2 className="flex min-w-0 items-center gap-2 text-[16px] font-semibold text-chat-name">
                <span aria-hidden className="msr flex-none text-[20px] text-claude-dark">troubleshoot</span>
                <span className="truncate">{t(paneInvestigar === null ? 'inv.tituloChat' : 'inv.tab')}</span>
              </h2>
            </div>
            <div className="min-h-0 flex-1 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <InvestigationPanel
                conv={conv}
                threadKey={threadKey}
                chatKey={chatKey}
                request={investigacionRequest}
                onPaneChange={setPaneInvestigar}
                onUseReply={(texto) => {
                  setDraft(texto);
                  setTab('responder');
                  if (!investigarAlLado) setInvestigarVisible(false);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
                onNotifyClient={async (texto) => {
                  const target = await convDestino();
                  if (!target || !agent) throw new Error('No conversation to write to');
                  const nombreChat = agent.perfil?.nombreChat ?? agent.perfil?.nombre ?? 'Soporte';
                  await agentSendMessage(target, agent.uid, nombreChat, texto, false);
                  anclarAlFondo();
                }}
              />
            </div>
          </aside>
        </>
      )}
    </div>
  );
});

/** Convierte URLs del texto en enlaces clicables (resto queda como texto plano). */
export function linkificar(texto: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(?:https?:\/\/|www\.)[^\s]+/gi;
  let last = 0;
  let i = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) {
    if (m.index > last) out.push(texto.slice(last, m.index));
    let url = m[0];
    const trail = url.match(/[.,;:!?)\]]+$/);
    const suffix = trail ? trail[0] : '';
    if (suffix) url = url.slice(0, -suffix.length);
    const href = url.startsWith('http') ? url : `https://${url}`;
    out.push(
      <a
        key={i++}
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-navy underline break-all hover:text-navy-light"
      >
        {url}
      </a>,
    );
    if (suffix) out.push(suffix);
    last = m.index + m[0].length;
  }
  if (last < texto.length) out.push(texto.slice(last));
  return out;
}

/**
 * Mini-markdown seguro para los cuerpos de mensaje (el bot responde con este
 * formato): **negrita**, *cursiva*, `código` y listas (- / 1.). Construye nodos
 * React — nunca HTML crudo — y linkifica las URLs del texto plano.
 */
function renderInline(texto: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(`[^`\n]+`)|(\*\*[^*\n][^*]*?\*\*)|(\*[^*\s][^*\n]*?\*)/g;
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) {
    if (m.index > last) out.push(...linkificar(texto.slice(last, m.index)));
    if (m[1]) {
      out.push(
        <code key={`c${k++}`} className="bg-black/[.07] rounded px-1 font-mono text-[0.9em]">
          {m[1].slice(1, -1)}
        </code>,
      );
    } else if (m[2]) {
      out.push(<b key={`b${k++}`}>{renderInline(m[2].slice(2, -2))}</b>);
    } else {
      out.push(<i key={`i${k++}`}>{renderInline(m[3].slice(1, -1))}</i>);
    }
    last = m.index + m[0].length;
  }
  if (last < texto.length) out.push(...linkificar(texto.slice(last)));
  return out;
}

export function renderMarkdown(texto: string): React.ReactNode[] {
  const lines = texto.split('\n');
  const out: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  const BULLET = /^\s*[-*•]\s+(.*)$/;
  const ORDERED = /^\s*\d+[.)]\s+(.*)$/;
  while (i < lines.length) {
    const esBullet = BULLET.test(lines[i]);
    const esOrdered = !esBullet && ORDERED.test(lines[i]);
    if (esBullet || esOrdered) {
      const re = esBullet ? BULLET : ORDERED;
      const items: string[] = [];
      while (i < lines.length && re.test(lines[i])) {
        items.push(re.exec(lines[i])![1]);
        i++;
      }
      const li = items.map((it, j) => <li key={j}>{renderInline(it)}</li>);
      const cls = 'my-1 pl-5 whitespace-normal flex flex-col gap-0.5';
      out.push(
        esOrdered ? (
          <ol key={`l${k++}`} className={`list-decimal ${cls}`}>
            {li}
          </ol>
        ) : (
          <ul key={`l${k++}`} className={`list-disc ${cls}`}>
            {li}
          </ul>
        ),
      );
      continue;
    }
    out.push(...renderInline(lines[i]));
    if (i < lines.length - 1) out.push('\n');
    i++;
  }
  return out;
}

/** Whether what's typed goes to the contact or stays as an internal note. */
function ModoRespuesta({ modo, onModo }: { modo: 'responder' | 'nota'; onModo(m: 'responder' | 'nota'): void }) {
  const t = useT();
  const [abierto, setAbierto] = useState(false);
  const etiqueta = { responder: t('inbox.responder'), nota: t('inbox.notaInterna') };
  return (
    <div className="relative ml-1 min-w-0" onKeyDown={(e) => e.key === 'Escape' && setAbierto(false)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
        className={`flex h-9 max-w-full items-center gap-1 rounded-full border pl-3.5 pr-2 text-[13.5px] font-semibold hover:bg-black/5 ${
          modo === 'nota' ? 'border-gold text-warn-dark' : 'border-warm-border text-ink'
        }`}
      >
        {modo === 'nota' && <span className="msr text-[15px]">lock</span>}
        <span className="truncate">{etiqueta[modo]}</span>
        <span className="msr text-[20px]">arrow_drop_down</span>
      </button>
      {abierto && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setAbierto(false)} aria-hidden />
          <div
            role="menu"
            className="absolute bottom-full left-0 z-30 mb-1.5 w-max min-w-44 rounded-2xl bg-white p-1.5 shadow-raised"
          >
            {(['responder', 'nota'] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="menuitemradio"
                aria-checked={modo === m}
                onClick={() => {
                  onModo(m);
                  setAbierto(false);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13.5px] text-ink hover:bg-cream-1 touch:min-h-10"
              >
                <span className="msr text-[18px] text-warm-gray">{m === 'nota' ? 'lock' : 'reply'}</span>
                <span className="flex-1">{etiqueta[m]}</span>
                {modo === m && <span className="msr text-[18px] text-navy">check</span>}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Where a conversation was resolved: just the check, and a click shows or hides the text. */
function MarcaResuelta({ texto }: { texto: string }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <button
      type="button"
      onClick={() => setAbierta((v) => !v)}
      title={abierta ? undefined : texto}
      aria-label={texto}
      aria-expanded={abierta}
      className={`inline-flex items-center gap-1.5 text-[10px] tracking-wide rounded-full bg-ok-bg text-ok-dark ${
        abierta ? 'px-3 py-1' : 'p-1'
      }`}
    >
      <span className="msr text-[16px]">check_circle</span>
      {abierta && texto}
    </button>
  );
}

/** Whether a row draws a message bubble, and not a notice, a note or the survey. */
function esBurbuja(m: Message): boolean {
  return !m.interno && m.sender.tipo !== 'sistema' && m.tipoContenido !== 'sistema' && m.tipoContenido !== 'csat';
}

/** Team messages the contact has seen. Their counter holds how many are still unread, so those are the last ones. */
function mensajesVistos(filas: { convId: string; msg: Row<Message> }[], convs: Map<string, Row<Conversation>>): Set<string> {
  const vistos = new Set<string>();
  const posteriores = new Map<string, number>();
  for (let i = filas.length - 1; i >= 0; i--) {
    const { convId, msg } = filas[i];
    const conv = convs.get(convId);
    const { sender, interno, bienvenida } = msg.data;
    if (!conv || interno || (sender.tipo !== 'agent' && sender.tipo !== 'bot')) continue;
    const sinLeer = Math.max(0, ...destinosNoLeidos(conv).map((d) => conv.data.unread?.[d] ?? 0));
    const despues = posteriores.get(convId) ?? 0;
    if (despues >= sinLeer) vistos.add(msg.id);
    // Automatic greetings don't add to the counter.
    if (!bienvenida) posteriores.set(convId, despues + 1);
  }
  return vistos;
}

function Burbuja({
  m,
  idioma,
  msgId,
  continua,
  visto,
  grupo,
  dataConvId,
  selfId,
  menuAbierto,
  onMenu,
  onReaccion,
  onVerTicket,
  onIrMensaje,
  onResponder,
  onInvestigar,
  onEditar,
  onVerConvBot,
  onAbrirAdjunto,
}: {
  m: Message;
  idioma: Idioma;
  msgId?: string;
  /** Follows another bubble from the same person: closer to it and without a tail. */
  continua?: boolean;
  /** The contact has seen it (only drawn on the team's messages). */
  visto?: boolean;
  grupo: boolean;
  dataConvId?: string;
  selfId?: string;
  menuAbierto?: boolean;
  onMenu?(): void;
  onReaccion?(emoji: string): void;
  onVerTicket?(ticketId: string): void;
  onIrMensaje?(messageId: string): void;
  onResponder?(r: { messageId: string; texto: string; senderNombre: string }): void;
  onInvestigar?(): void;
  onEditar?(): void;
  /** Mensajes de sistema con botConvRef: abre la conversación del bot de origen. */
  onVerConvBot?(): void;
  /** Abre el visor in-app de adjuntos (imágenes/PDF). */
  onAbrirAdjunto?(url: string): void;
}) {
  const t = useT();
  const own = m.sender.tipo === 'agent';
  const bot = m.sender.tipo === 'bot';
  const sistema = m.sender.tipo === 'sistema';
  const reacciones = Object.entries(m.reacciones ?? {}).filter(([, ids]) => ids.length > 0);

  // Swipe-to-reply (WhatsApp): drag right to quote — also the reply path for
  // media messages on touch, whose tap opens the viewer instead of the menu.
  const swipe = useRef<{ x: number; y: number; dx: number; eje: 'h' | 'v' | null } | null>(null);
  const swipeReciente = useRef(false);
  const burbujaRef = useRef<HTMLDivElement>(null);
  function swipeMove(t: React.Touch) {
    const s = swipe.current;
    const el = burbujaRef.current;
    if (!s || !el) return;
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (!s.eje) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      // Right-and-mostly-horizontal captures the gesture; anything else scrolls.
      s.eje = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.3 ? 'h' : 'v';
    }
    if (s.eje !== 'h') return;
    s.dx = Math.max(0, Math.min(dx, 96));
    el.style.transition = 'none';
    el.style.transform = `translateX(${s.dx * 0.55}px)`;
    el.style.setProperty('--swipe', String(Math.min(1, s.dx / 56)));
  }
  function swipeEnd(cancelado: boolean) {
    const s = swipe.current;
    const el = burbujaRef.current;
    swipe.current = null;
    if (!s || !el) return;
    el.style.transition = 'transform .18s ease';
    el.style.transform = '';
    el.style.setProperty('--swipe', '0');
    swipeReciente.current = s.dx > 10; // suppress the tap that follows a drag
    if (!cancelado && s.eje === 'h' && s.dx >= 56 && onResponder) {
      onResponder({
        messageId: msgId ?? '',
        texto: m.texto || resumenAdjunto(m),
        senderNombre: m.sender.nombre,
      });
    }
  }

  const chipTicket = m.ticketRef ? (
    <button
      type="button"
      onClick={() => onVerTicket?.(m.ticketRef!.ticketId)}
      className="inline-flex items-center gap-1 rounded-md bg-tag-blue-bg px-2 py-1 text-[11px] font-bold text-navy transition hover:brightness-95 disabled:cursor-default disabled:hover:brightness-100"
      disabled={!onVerTicket}
    >
      <span className="msr text-[13px]">confirmation_number</span>
      {formatTicketNumber(m.ticketRef.numero)}
    </button>
  ) : null;

  if (sistema) {
    return (
      <div
        data-convid={dataConvId}
        className="self-center flex flex-col items-center gap-1.5"
      >
        <span className="text-[11px] text-warm-gray bg-white shadow-card rounded-full px-3 py-1">
          {m.texto}
        </span>
        {chipTicket}
        {m.botConvRef && onVerConvBot && (
          <button
            type="button"
            onClick={onVerConvBot}
            className="inline-flex items-center gap-1 rounded-md bg-ai-bg px-2 py-1 text-[11px] font-bold text-ai transition hover:brightness-95"
          >
            <span className="msr text-[13px]">smart_toy</span>
            {t('inbox.verConvBot')}
          </button>
        )}
      </div>
    );
  }
  // Time and ticks. They share the text's last line when nothing comes after it, as in WhatsApp.
  const meta = (
    <>
      {!!m.editadoAt && (
        <span className="relative cursor-help group/ed">
          editado
          {m.textoAnterior && (
            <span className="hidden group-hover/ed:flex flex-col gap-0.5 absolute bottom-full right-0 mb-1.5 w-max max-w-[240px] bg-[#2b2b2b] text-white text-[11px] font-normal leading-snug px-2 py-1.5 rounded-lg shadow-raised z-30 whitespace-pre-wrap break-words text-left normal-case">
              <b className="text-[9px] font-semibold opacity-60">Versión anterior</b>
              <span>{m.textoAnterior}</span>
            </span>
          )}
          <span> · </span>
        </span>
      )}
      <span title={own ? m.sender.nombre : undefined}>{fmtHora(m.createdAt)}</span>
      {own && (
        <span
          role="img"
          aria-label={t(visto ? 'inbox.visto' : 'inbox.enviado')}
          title={t(visto ? 'inbox.visto' : 'inbox.enviado')}
          className="msr text-[17px] leading-none text-[#54565A]"
        >
          {visto ? 'done_all' : 'check'}
        </span>
      )}
    </>
  );
  const metaEnLinea = !!m.texto && !chipTicket && !(bot && m.feedback);
  const totalReacciones = reacciones.reduce((n, [, ids]) => n + ids.length, 0);
  const acciones: MessageAction[] = [];
  if (onResponder && (m.texto || m.adjuntos?.length)) {
    acciones.push({
      icono: 'reply',
      texto: t('msg.responder'),
      onClick: () => {
        onMenu?.();
        onResponder({
          messageId: msgId ?? '',
          texto: m.texto || resumenAdjunto(m),
          senderNombre: m.sender.nombre,
        });
      },
    });
  }
  if (m.texto) {
    acciones.push({
      icono: 'content_copy',
      texto: t('msg.copiar'),
      onClick: () => {
        onMenu?.();
        void navigator.clipboard?.writeText(m.texto);
      },
    });
  }
  if (onEditar && !!selfId && m.sender.id === selfId && m.texto) {
    acciones.push({
      icono: 'edit',
      texto: t('msg.editar'),
      onClick: () => {
        onMenu?.();
        onEditar();
      },
    });
  }
  if (onInvestigar) {
    acciones.push({
      icono: 'troubleshoot',
      texto: t('inv.investigarMensaje'),
      aparte: true,
      onClick: () => {
        onMenu?.();
        onInvestigar();
      },
    });
  }

  if (m.interno) {
    return (
      <div
        data-convid={dataConvId}
        className="self-end max-w-[70%] bg-gold-bg border border-gold/40 rounded-xl px-3 py-2"
      >
        <div className="flex items-center gap-1 text-[10px] font-bold text-warn-dark mb-0.5">
          <span className="msr text-[12px]">lock</span>
          NOTA INTERNA · {m.sender.nombre}
        </div>
        <div className="text-[14.2px] leading-[19px] text-ink-2 whitespace-pre-wrap">{linkificar(m.texto)}</div>
        <div className="text-[11.5px] text-warm-gray-2 text-right mt-0.5">{fmtHora(m.createdAt)}</div>
      </div>
    );
  }
  return (
    <div
      data-convid={dataConvId}
      className={`group flex max-w-[85%] sm:max-w-[70%] ${own ? 'self-end' : 'self-start'} ${continua ? '-mt-2' : ''} ${reacciones.length > 0 ? 'mb-[30px]' : ''}`}
    >
      <div
        ref={burbujaRef}
        data-msgid={msgId}
        onClick={(e) => {
          e.stopPropagation();
          if (swipeReciente.current) {
            swipeReciente.current = false;
            return;
          }
          // Touch devices have no hover (no chevron): tapping the bubble
          // itself toggles the actions menu. Inner links/buttons keep their
          // own behavior.
          if (
            window.matchMedia('(hover: none)').matches &&
            !(e.target as HTMLElement).closest('a, button')
          ) {
            onMenu?.();
          }
        }}
        onTouchStart={(e) => {
          swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, eje: null };
        }}
        onTouchMove={(e) => swipeMove(e.touches[0])}
        onTouchEnd={() => swipeEnd(false)}
        onTouchCancel={() => swipeEnd(true)}
        className={`relative min-w-0 rounded-[10px] px-2.5 py-1.5 shadow-[0_1px_1px_rgba(11,20,26,0.13)] ${own ? 'bg-[#D9FDD3]' : 'bg-white'} ${
          continua ? '' : own ? 'chat-tail-out' : 'chat-tail-in'
        }`}
      >
        {/* Swipe-to-reply affordance: fades in as the bubble drags right. */}
        <span
          aria-hidden
          className="msr absolute -left-8 top-1/2 -mt-2.5 text-[19px] text-warm-gray-2 opacity-[var(--swipe,0)] pointer-events-none"
        >
          reply
        </span>
        {/* Flechita: abre menú de acciones (reaccionar / responder / copiar). */}
        <button
          type="button"
          aria-label="Opciones"
          data-flecha
          onClick={() => onMenu?.()}
          className="absolute z-10 top-1 right-1 h-5 w-5 rounded-full bg-inherit text-[#667781] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:hidden flex items-center justify-center transition-opacity"
        >
          <span className="msr text-[16px]">expand_more</span>
        </button>
        {menuAbierto && (
          <MessageMenu
            idioma={idioma}
            t={t}
            propio={own}
            ancla={() => burbujaRef.current}
            onReaccion={(emoji) => onReaccion?.(emoji)}
            onClose={() => onMenu?.()}
            acciones={acciones}
          />
        )}
        {(grupo || bot) && !continua && (
          <div className={`text-[13px] leading-[18px] font-semibold ${bot ? 'text-ai' : 'text-navy'}`}>{m.sender.nombre}</div>
        )}
        {m.replyTo && (
          <button
            type="button"
            onClick={() => onIrMensaje?.(m.replyTo!.messageId)}
            className="-mx-1 -mt-0.5 mb-1 block w-[calc(100%+8px)] text-left rounded-[7px] bg-black/5 border-l-4 border-navy px-2.5 py-1.5 transition-colors hover:bg-black/10"
          >
            <div className="text-[12.5px] font-semibold text-navy">{m.replyTo.senderNombre}</div>
            <div className="text-[13px] text-warm-gray truncate max-w-[240px]">
              {m.replyTo.texto}
            </div>
          </button>
        )}
        <Adjuntos adjuntos={m.adjuntos} onAbrir={onAbrirAdjunto} />
        {m.texto && (
          <div className="text-[14.2px] leading-[19px] text-chat-name whitespace-pre-wrap break-words">
            {renderMarkdown(m.texto)}
            {/* Room for the time on the last line; if it doesn't fit, it opens a new one. */}
            {metaEnLinea && (
              <span
                aria-hidden
                className={`inline-block h-0 select-none ${own ? 'w-[58px]' : 'w-[38px]'} ${m.editadoAt ? '!w-[104px]' : ''}`}
              />
            )}
          </div>
        )}
        {chipTicket && <div className="mt-1">{chipTicket}</div>}
        {/* Voto "¿te sirvió?" que recibió esta respuesta del bot. */}
        {bot && m.feedback && (
          <div className="mt-1">
            <span
              className={`inline-flex items-center gap-1 text-[10.5px] font-bold rounded-full px-2 py-0.5 ${
                m.feedback === 'helpful' ? 'bg-ok-bg text-ok-dark' : 'bg-danger-bg text-danger'
              }`}
            >
              <span className="msr text-[12px]">
                {m.feedback === 'helpful' ? 'thumb_up' : 'thumb_down'}
              </span>
              {m.feedback === 'helpful' ? t('inbox.feedbackUtil') : t('inbox.feedbackNoUtil')}
            </span>
          </div>
        )}
        {reacciones.length > 0 && (
          <div className={`mm-reacciones ${own ? 'mm-reacciones-propio' : ''}`}>
            {reacciones.map(([emoji]) => (
              <button key={emoji} type="button" aria-label={emoji} onClick={() => onReaccion?.(emoji)}>
                {emoji}
              </button>
            ))}
            {totalReacciones > 1 && <span>{totalReacciones}</span>}
          </div>
        )}
        <div
          className={`flex items-center justify-end gap-0.5 text-[11px] leading-4 text-chat-text ${
            metaEnLinea ? 'absolute bottom-1 right-2' : 'mt-0.5'
          }`}
        >
          {meta}
        </div>
      </div>
    </div>
  );
}

/** Adjuntos de un mensaje: imagen, video o archivo (mismo formato que el widget). */
/** PDF detection: `tipo` collapses every non-media file into 'archivo'. */
export function esPdf(a: Attachment): boolean {
  return (
    a.mimeType === 'application/pdf' ||
    (a.nombre ?? a.storagePath ?? '').toLowerCase().endsWith('.pdf')
  );
}

/** Quote preview for attachment-only messages ("📷 Foto", "📄 recibo.pdf"). */
function resumenAdjunto(m: Message): string {
  const a = m.adjuntos?.[0];
  if (!a) return '';
  if (a.tipo === 'imagen') return '📷 Foto';
  if (a.tipo === 'video') return '🎥 Video';
  return `📄 ${a.nombre ?? 'Archivo'}`;
}

function Adjuntos({
  adjuntos,
  onAbrir,
}: {
  adjuntos?: Attachment[];
  onAbrir?: (url: string) => void;
}) {
  if (!adjuntos?.length) return null;
  return (
    <div className="flex flex-col gap-1.5 mb-1">
      {adjuntos.map((a, i) => {
        if (a.tipo === 'imagen' && a.url) {
          return (
            // Abre el visor in-app (no una pestaña nueva).
            <button
              key={i}
              type="button"
              onClick={() => a.url && onAbrir?.(a.url)}
              className="block p-0 border-0 bg-transparent cursor-pointer text-left"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={a.url}
                alt={a.nombre ?? 'imagen'}
                className="max-w-[240px] max-h-[240px] rounded-lg block object-cover"
              />
            </button>
          );
        }
        if (a.tipo === 'video' && a.url) {
          return (
            <video
              key={i}
              src={a.url}
              controls
              preload="metadata"
              className="max-w-[260px] rounded-lg block"
            />
          );
        }
        if (esPdf(a) && a.url) {
          return (
            <button
              key={i}
              type="button"
              onClick={() => a.url && onAbrir?.(a.url)}
              className="inline-flex items-center gap-2 bg-cream-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-navy hover:bg-cream-3 transition-colors max-w-[240px] cursor-pointer border-0"
            >
              <span className="msr text-[16px] flex-none">picture_as_pdf</span>
              <span className="truncate">{a.nombre ?? 'archivo'}</span>
            </button>
          );
        }
        return (
          <a
            key={i}
            href={a.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-cream-2 rounded-lg px-3 py-2 text-[12.5px] font-semibold text-navy hover:bg-cream-3 transition-colors max-w-[240px]"
          >
            <span className="msr text-[16px] flex-none">description</span>
            <span className="truncate">{a.nombre ?? 'archivo'}</span>
          </a>
        );
      })}
    </div>
  );
}

/** Estado de la encuesta CSAT de una conversación: estrellas + comentario si el
 *  cliente calificó, o "sin responder aún". Reactivo a la colección `csat`. */
function CsatIndicator({
  convId,
  idioma,
  dataConvId,
}: {
  convId: string;
  idioma: Idioma;
  dataConvId?: string;
}) {
  const csats = useCsat(convId);
  const rating = csats[0]?.data.rating;
  const comentario = csats[0]?.data.comentario;
  return (
    <div
      data-convid={dataConvId}
      className="self-center my-1 flex flex-col items-center gap-1 bg-cream-2 rounded-xl px-4 py-2.5 max-w-[300px]"
    >
      <div className="flex items-center gap-1.5 text-[9.5px] font-bold tracking-wider text-warm-gray-2">
        <span className="msr text-[13px]">reviews</span>
        {idioma === 'es' ? 'Encuesta de satisfacción' : 'Satisfaction survey'}
      </div>
      {rating ? (
        <>
          <div className="flex gap-0.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <span
                key={n}
                className="msr text-[17px]"
                style={{
                  color: n <= rating ? '#E3A93C' : '#D9D3C7',
                  fontVariationSettings: n <= rating ? "'FILL' 1" : "'FILL' 0",
                }}
              >
                star
              </span>
            ))}
          </div>
          {comentario && (
            <div className="text-[11.5px] text-ink-2 text-center leading-snug">“{comentario}”</div>
          )}
        </>
      ) : (
        <div className="text-[11px] text-warm-gray-2">
          {idioma === 'es' ? 'Enviada · sin responder aún' : 'Sent · awaiting response'}
        </div>
      )}
    </div>
  );
}
