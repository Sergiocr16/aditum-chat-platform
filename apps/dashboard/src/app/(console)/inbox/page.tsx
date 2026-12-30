'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Conversation } from '@aditum-chat/shared';
import { firstName, categoryLabel, conversationStatusLabels } from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { useNavViews, useSectionView } from '@/lib/nav';
import { useMobileTopbar, useSiteFilter } from '@/components/Shell';
import {
  collapseByContact,
  destinosNoLeidos,
  fmtFechaChat,
  iniciales,
  useConversations,
  useDoc,
  useSites,
  withoutParkedBots,
  type InboxFiltro,
  type InboxRow,
} from '@/lib/data';
import { CHAT_MIN_WIDTH, ConversationView, type ConversationViewHandle } from '@/components/ConversationView';
import { ContextPanel } from '@/components/ContextPanel';
import { GroupContextPanel } from '@/components/GroupContextPanel';
import { ResizeHandle, useColumnWidth, useMediaQuery } from '@/components/ResizeHandle';

const FILTROS: { key: InboxFiltro; msg: 'inbox.filtro.todas' | 'inbox.filtro.mias' | 'inbox.filtro.bot' | 'inbox.filtro.equipos' | 'inbox.filtro.sinAsignar' | 'inbox.filtro.esperando' | 'inbox.filtro.resueltas'; icon?: string }[] = [
  { key: 'todas', msg: 'inbox.filtro.todas' },
  { key: 'mias', msg: 'inbox.filtro.mias' },
  { key: 'bot', msg: 'inbox.filtro.bot' },
  { key: 'equipos', msg: 'inbox.filtro.equipos', icon: 'groups' },
  { key: 'sin_asignar', msg: 'inbox.filtro.sinAsignar' },
  { key: 'esperando', msg: 'inbox.filtro.esperando', icon: 'hourglass_empty' },
  { key: 'resueltas', msg: 'inbox.filtro.resueltas', icon: 'check_circle' },
];

export default function InboxPage() {
  const { agent } = useAuth();
  const t = useT();
  const { siteId } = useSiteFilter();
  const [filtro, setFiltro] = useSectionView<InboxFiltro>('/inbox');
  // Con el panel del menú fijo, la lista de chats va adentro de él y no en una columna propia.
  const { panelFixed: panelFijo, slots } = useNavViews();
  const [selId, setSelId] = useState<string | null>(null);
  const [scrollAOrigen, setScrollAOrigen] = useState<string | null>(null);
  // Viene de la página de Investigaciones (/inbox?c=<convId>&inv=<id>).
  const [investigacionLink, setInvestigacionLink] = useState<{ convId: string; id: string } | null>(null);

  // Deep link a una conversación (/inbox?c=<convId> desde una notificación push):
  // la selecciona y sube el hilo hasta ella.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const c = params.get('c');
    if (c) {
      setSelId(c);
      setScrollAOrigen(c);
      const inv = params.get('inv');
      if (inv) setInvestigacionLink({ convId: c, id: inv });
    }
  }, []);

  const convs = useConversations(siteId, filtro, agent?.uid ?? '_');
  const enEspera = useConversations(siteId, 'esperando', agent?.uid ?? '_');
  const sites = useSites();
  const siteNombre = useMemo(
    () => Object.fromEntries(sites.map((s) => [s.id, s.data.nombre])),
    [sites],
  );

  // One row per CONTACT in the active-inbox filters (a contact can hold a live
  // bot doc AND a live agent doc); registry-style filters stay one row per doc.
  const filas = useMemo<InboxRow[]>(() => {
    const colapsar = filtro === 'todas' || filtro === 'mias' || filtro === 'sin_asignar';
    if (colapsar) return collapseByContact(withoutParkedBots(convs, enEspera));
    if (filtro === 'resueltas') {
      // One row per chat, its most recent resolved segment: resolving again
      // must not stack rows. Bot cycles live under the Bot filter (the
      // context panel lists every segment anyway).
      const sinBot = convs.filter((c) => (c.data.subcanal ?? 'agente') !== 'bot');
      return collapseByContact(sinBot).map((r) => ({ ...r, botVivo: false }));
    }
    return convs.map((c) => ({
      conv: c,
      unreadTotal: c.data.unread?.agentes ?? 0,
      botVivo: false,
    }));
  }, [convs, enEspera, filtro]);

  const abiertas = filas.filter((r) => r.conv.data.estado !== 'resolved').length;
  // La selección puede venir de fuera de la lista filtrada (ej. "Ver conversación
  // completa" desde el panel de contexto) — en ese caso se carga por id.
  const externa = useDoc<Conversation>(
    selId && !convs.some((c) => c.id === selId) ? `conversations/${selId}` : null,
  );
  const sel = convs.find((c) => c.id === selId) ?? externa ?? null;
  const idioma = agent?.idioma ?? 'es';

  // Toggle de sonido (el listener global vive en el Shell — suena en toda la consola).
  const [sonido, setSonido] = useState(true);
  useEffect(() => {
    setSonido(localStorage.getItem('aditum-chat-sonido') !== 'off');
  }, []);

  function toggleSonido() {
    const next = !sonido;
    setSonido(next);
    localStorage.setItem('aditum-chat-sonido', next ? 'on' : 'off');
  }

  // Colapsar el panel de contexto (escritorio) — preferencia persistida.
  const [ctxColapsado, setCtxColapsado] = useState(false);
  useEffect(() => {
    setCtxColapsado(localStorage.getItem('aditum-chat-ctx-colapsado') === 'on');
  }, []);
  function toggleCtxColapsado() {
    // With Investigar open, the button hides the side panel altogether.
    const next = investigando || !ctxColapsado;
    setCtxColapsado(next);
    localStorage.setItem('aditum-chat-ctx-colapsado', next ? 'on' : 'off');
  }

  // Anchos redimensionables de las columnas (persistentes). Se aplican solo tras
  // montar para evitar mismatch de hidratación con el export estático.
  const [montado, setMontado] = useState(false);
  useEffect(() => setMontado(true), []);
  const esLg = useMediaQuery('(min-width: 1024px)');
  // One width for the context panel and Investigar, which take each other's place.
  const contexto = useColumnWidth('aditum-inbox-panel', 400, 340, 760);
  const esDirectaCtx = !!(sel && sel.data.tipo === 'directa' && sel.data.contactId);
  const esGrupoCtx = !!(sel && sel.data.tipo === 'grupo');
  const mostrarCtx = esDirectaCtx || esGrupoCtx;
  // The investigations panel takes the context panel's place while it's open.
  const [investigando, setInvestigando] = useState(false);
  const ctxOculto = ctxColapsado || investigando;

  // Below lg the context panel becomes a drawer; reset it when switching conversations.
  const [ctxAbierto, setCtxAbierto] = useState(false);
  useEffect(() => setCtxAbierto(false), [selId]);

  // Mobile: hide the shell topbar while a conversation is open (more vertical
  // space; the conversation header's back arrow keeps navigation reachable).
  const { setOculto: setTopbarOculto } = useMobileTopbar();
  const hayConv = !!sel;
  useEffect(() => {
    setTopbarOculto(hayConv);
    return () => setTopbarOculto(false);
  }, [hayConv, setTopbarOculto]);

  // Para que el panel de contexto pueda subir el hilo a una conversación anterior.
  const convViewRef = useRef<ConversationViewHandle>(null);
  function abrirInvestigaciones() {
    convViewRef.current?.abrirInvestigaciones();
    setCtxAbierto(false);
  }

  // Deep link a un segmento concreto (ej. "Ver conversación" desde un ticket):
  // una vez montada la vista de esa conversación, sube el hilo hasta ella.
  useEffect(() => {
    if (!scrollAOrigen || sel?.id !== scrollAOrigen) return;
    const id = setTimeout(() => {
      convViewRef.current?.scrollToConversation(scrollAOrigen);
      setScrollAOrigen(null);
    }, 500);
    return () => clearTimeout(id);
  }, [scrollAOrigen, sel]);

  const contador = <>· {t('inbox.abiertas', { n: abiertas })}</>;
  const botonSonido = (
    <button
      onClick={toggleSonido}
      title={sonido ? 'Silenciar notificaciones' : 'Activar sonido'}
      className={`msr text-[18px] ${sonido ? 'text-navy' : 'text-warm-gray-3'}`}
    >
      {sonido ? 'notifications_active' : 'notifications_off'}
    </button>
  );
  const filtros = (
    <div className="flex flex-wrap gap-1.5">
      {FILTROS.map((f) => (
        <button
          key={f.key}
          onClick={() => setFiltro(f.key)}
          className={`flex items-center gap-1 text-[12.5px] font-semibold px-2.5 py-1 rounded-full border transition-colors ${
            filtro === f.key
              ? 'bg-navy border-navy text-white'
              : 'bg-cream-1 border-transparent text-chat-name hover:bg-cream-2'
          }`}
        >
          {f.icon && <span className="msr text-[14px]">{f.icon}</span>}
          {t(f.msg)}
        </button>
      ))}
    </div>
  );
  const chats = (
    <div className="flex-1 overflow-y-auto px-2 pb-2">
      {filas.map((r) => (
        <ConversationRow
          key={r.conv.id}
          row={r}
          activa={r.conv.id === selId}
          siteNombre={siteNombre[r.conv.data.siteId] ?? r.conv.data.siteId}
          idioma={idioma}
          uid={agent?.uid}
          onClick={() => setSelId(r.conv.id)}
          t={t}
        />
      ))}
      {filas.length === 0 && (
        <div className="p-6 text-sm text-chat-name text-center">—</div>
      )}
    </div>
  );

  return (
    <div className="flex h-full">
      {panelFijo &&
        slots.title &&
        createPortal(
          <>
            <span className="min-w-0 flex-1 truncate pt-1 text-[13px] font-medium text-chat-name">{contador}</span>
            {botonSonido}
          </>,
          slots.title,
        )}
      {panelFijo &&
        slots.body &&
        createPortal(
          <>
            <div className="flex-none px-4 pb-3">{filtros}</div>
            {chats}
          </>,
          slots.body,
        )}

      {/* Móvil: la lista ocupa la pantalla hasta abrir una conversación. En escritorio vive solo en el
          panel del menú: si lo contraen, se va con él. */}
      {!panelFijo && (
        <section
          className={`${sel ? 'hidden' : 'flex'} w-full flex-none flex-col bg-white md:hidden`}
        >
          <header className="px-4 pt-4 pb-2">
            <h1 className="mb-3 flex items-center text-[15px] font-bold">
              <span className="flex-1">
                Inbox <span className="font-medium text-chat-name">{contador}</span>
              </span>
              {botonSonido}
            </h1>
            {filtros}
          </header>
          {chats}
        </section>
      )}

      {/* Conversación activa — en móvil ocupa toda la pantalla */}
      <section
        className={`${sel ? 'chat-card flex' : 'hidden md:flex'} ${panelFijo ? '' : 'chat-card-first'} flex-1 min-w-0 lg:min-w-[320px] flex-col bg-cream-1`}
      >
        {sel ? (
          <ConversationView
            ref={convViewRef}
            key={sel.id}
            conv={sel}
            onBack={() => setSelId(null)}
            onOpenConversation={setSelId}
            onOpenContext={mostrarCtx ? () => setCtxAbierto(true) : undefined}
            ctxColapsado={ctxColapsado && !investigando}
            onToggleCtx={mostrarCtx ? toggleCtxColapsado : undefined}
            anchoPanel={contexto}
            onInvestigarChange={setInvestigando}
            investigacionId={investigacionLink?.convId === sel.id ? investigacionLink.id : null}
          />
        ) : (
          <InboxVacio filas={filas} t={t} />
        )}
      </section>

      {/* Divisor arrastrable conversación ↔ contexto (pantallas anchas) */}
      {montado && esLg && mostrarCtx && !ctxOculto && (
        <ResizeHandle
          className="-ml-2.5 hidden lg:flex"
          onStart={(e) => {
            const chat = e.currentTarget.previousElementSibling?.clientWidth ?? 0;
            const panel = e.currentTarget.nextElementSibling?.clientWidth ?? 0;
            contexto.startDrag(e, -1, chat + panel - CHAT_MIN_WIDTH);
          }}
          onReset={contexto.reset}
        />
      )}

      {/* Backdrop for the mobile context drawer */}
      {ctxAbierto && mostrarCtx && (
        <div
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
          onClick={() => setCtxAbierto(false)}
          aria-hidden
        />
      )}

      {/* Panel de contexto: residente (directa) o equipo (grupo) */}
      {esDirectaCtx && (
        <ContextPanel
          contactId={sel!.data.contactId!}
          onScrollToConversation={(id) => convViewRef.current?.scrollToConversation(id)}
          onTicketCreado={(id) => convViewRef.current?.refrescarYVer(id)}
          onOpenInvestigations={abrirInvestigaciones}
          width={montado && esLg ? contexto.width : undefined}
          abierto={ctxAbierto}
          onClose={() => setCtxAbierto(false)}
          colapsado={ctxOculto}
        />
      )}
      {esGrupoCtx && (
        <GroupContextPanel
          conv={sel!}
          onScrollToConversation={(id) => convViewRef.current?.scrollToConversation(id)}
          onTicketCreado={(id) => convViewRef.current?.refrescarYVer(id)}
          onOpenInvestigations={abrirInvestigaciones}
          width={montado && esLg ? contexto.width : undefined}
          abierto={ctxAbierto}
          onClose={() => setCtxAbierto(false)}
          colapsado={ctxOculto}
        />
      )}
    </div>
  );
}

/** Estado vacío del panel de conversación: guía + pulso de la bandeja visible. */
function InboxVacio({ filas, t }: { filas: InboxRow[]; t: ReturnType<typeof useT> }) {
  const abiertas = filas.filter((r) => r.conv.data.estado !== 'resolved').length;
  const sinLeer = filas.filter((r) => r.unreadTotal > 0).length;

  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="flex flex-col items-center text-center px-6">
        <div className="relative">
          <div className="h-16 w-16 rounded-full bg-white flex items-center justify-center rounded-[20px] shadow-[var(--card-shadow)]">
            <span className="msr text-[28px] text-chat-name">forum</span>
          </div>
          {sinLeer > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-[18px] min-w-[18px] px-1 rounded-full bg-navy text-white text-[12px] font-bold flex items-center justify-center">
              {sinLeer}
            </span>
          )}
        </div>
        <div className="mt-4 text-[14px] font-bold text-chat-name">{t('inbox.vacioTitulo')}</div>
        <div className="mt-1 text-[12px] text-chat-name max-w-[250px] leading-relaxed">
          {t('inbox.vacioSub')}
        </div>
        {abiertas > 0 && (
          <div className="mt-4 flex gap-1.5">
            <span className="text-[12px] font-semibold text-chat-name bg-white rounded-full shadow-card px-2.5 py-1">
              {t('inbox.vacioAbiertas', { n: abiertas })}
            </span>
            {sinLeer > 0 && (
              <span className="text-[12px] font-semibold text-navy bg-tag-blue-bg rounded-full px-2.5 py-1">
                {t('inbox.vacioSinLeer', { n: sinLeer })}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** One chat, laid out like WhatsApp's list: name and date, last message, and its tags underneath. */
function ConversationRow({
  row,
  activa,
  siteNombre,
  idioma,
  uid,
  onClick,
  t,
}: {
  row: InboxRow;
  activa: boolean;
  siteNombre: string;
  idioma: 'es' | 'en';
  uid?: string;
  onClick(): void;
  t: ReturnType<typeof useT>;
}) {
  const c = row.conv.data;
  const grupo = c.tipo === 'grupo';
  const nombre = grupo ? (c.groupName ?? c.clientNombre ?? 'Equipo') : (c.contactNombre ?? '—');
  const sinLeer = row.unreadTotal;
  const ultimo = c.lastMessage;
  const deAgente = ultimo?.senderTipo === 'agent';
  // The widget sets the contact's counter back to 0 when they open the chat.
  const visto = deAgente && destinosNoLeidos(row.conv).every((d) => !c.unread?.[d]);
  // The contact's own name is already the row's title, so only the others are named.
  const autor =
    deAgente && ultimo.senderId === uid
      ? t('inbox.tu')
      : grupo || deAgente
        ? firstName(ultimo?.senderNombre)
        : undefined;
  const origen = !grupo && c.groupName ? c.groupName : siteNombre;
  const lugar = grupo ? siteNombre : c.clientNombre || origen;
  const detalle = grupo
    ? t('inbox.participantes', { n: (c.participantes?.length ?? 1) - 1 })
    : [c.clientNombre, origen].filter(Boolean).join(' · ');

  return (
    <button
      onClick={onClick}
      title={detalle}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-3 text-left font-chat transition-colors ${
        activa ? 'bg-navy/10' : 'hover:bg-black/[0.04]'
      }`}
    >
      <div
        className={`flex h-[38px] w-[38px] flex-none items-center justify-center rounded-full text-[13px] font-medium ${
          grupo ? 'bg-ai-bg text-ai' : 'bg-cream-3 text-chat-name'
        }`}
      >
        {grupo ? <span className="msr msr-fill text-[20px]">group</span> : iniciales(nombre)}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="flex-1 truncate text-[16px] leading-[21px] text-chat-name">{nombre}</span>
          <span className={`flex-none text-[12px] ${sinLeer > 0 ? 'font-medium text-navy' : 'text-chat-text'}`}>
            {fmtFechaChat(ultimo?.at ?? c.updatedAt, idioma, t('inbox.ayer'))}
          </span>
        </div>
        <div className="mt-[3px] flex items-center gap-1 text-[14px] leading-5 text-chat-text">
          {deAgente && (
            <span
              role="img"
              aria-label={t(visto ? 'inbox.visto' : 'inbox.enviado')}
              title={t(visto ? 'inbox.visto' : 'inbox.enviado')}
              className="msr flex-none text-[18px]"
            >
              {visto ? 'done_all' : 'check'}
            </span>
          )}
          {ultimo?.senderTipo === 'bot' && (
            <span aria-hidden className="msr flex-none text-[17px] text-ai">
              smart_toy
            </span>
          )}
          <span className="flex-1 truncate">{ultimo ? `${autor ? `${autor}: ` : ''}${ultimo.texto}` : ''}</span>
          {sinLeer > 0 && (
            <span className="flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-navy px-1.5 text-[12px] font-medium text-white">
              {sinLeer}
            </span>
          )}
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {grupo && <Etiqueta className="bg-navy text-white">{t('inbox.chatGlobal')}</Etiqueta>}
          <Etiqueta className="bg-tag-blue-bg text-navy">{lugar}</Etiqueta>
          <Etiqueta className={ESTADO_COLOR[c.estado]}>{conversationStatusLabels[idioma][c.estado]}</Etiqueta>
          {row.botVivo && c.estado !== 'bot' && (
            <Etiqueta className="bg-ai-bg text-ai">{t('inbox.botActivo')}</Etiqueta>
          )}
          {c.estado === 'resolved' && c.categoria && (
            <Etiqueta className="bg-cream-2 text-chat-name">{categoryLabel(c.categoria, idioma)}</Etiqueta>
          )}
        </div>
      </div>
    </button>
  );
}

const ESTADO_COLOR: Record<Conversation['estado'], string> = {
  bot: 'bg-ai-bg text-ai',
  open: 'bg-gold-bg text-warn-dark',
  pending: 'bg-warn-bg text-warn-dark',
  resolved: 'bg-ok-bg text-ok-dark',
};

function Etiqueta({ className, children }: { className: string; children: string }) {
  return (
    <span
      className={`max-w-[150px] truncate font-medium leading-[18px] text-[12.5px] rounded-full px-2 ${className}`}
    >
      {children}
    </span>
  );
}
