'use client';

// Pantalla 1r — Contactos: directorio auto-poblado desde el chat.

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Contact, Idioma, Ticket } from '@aditum-chat/shared';
import { firstName } from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { PageHero } from '@/components/PageHero';
import { capitalizar, PanelProfile, PanelSection, TicketCard } from '@/components/PanelLista';
import { useSiteFilter } from '@/components/Shell';
import { TicketDetailModal } from '@/components/TicketDetailModal';
import { useT } from '@/lib/i18n';
import { usePanelFixed, useSectionOptions, useSectionView } from '@/lib/nav';
import {
  ensureAgentConversation,
  fmtRelativo,
  iniciales,
  useContactTickets,
  useSites,
  type Row,
} from '@/lib/data';
import { useClients, useContactConversations, useContacts } from '@/lib/data-contactos';

// Catálogo local (las pantallas nuevas no editan packages/shared).
const M = {
  es: {
    titulo: 'Contactos',
    guardados: 'Contactos guardados',
    dirAutoHint: 'Los contactos se guardan automáticamente al escribir por el chat',
    todosClientes: 'Todos los clientes',
    todosSitios: 'Todos los sitios',
    todosRoles: 'Todos los roles',
    buscar: 'Buscá por nombre o email…',
    colContacto: 'Contacto',
    colCliente: 'Cliente / Condominio',
    colSitio: 'Sitio',
    colActividad: 'Última actividad',
    colActividadDetalle: 'Actividad',
    conversar: 'Conversar',
    conversaciones: 'conversaciones',
    tickets: 'tickets',
    sinResultados: 'No hay contactos que coincidan con los filtros.',
    iniciarConversacion: 'Iniciar conversación',
    convRecientes: 'Conversaciones recientes',
    ticketsSec: 'Tickets',
    sinConversaciones: 'Todavía no hay conversaciones.',
    sinTickets: 'Todavía no hay tickets.',
    cerrar: 'Cerrar panel',
  },
  en: {
    titulo: 'Contacts',
    guardados: 'Saved contacts',
    dirAutoHint: 'Contacts are saved automatically when they write through the chat',
    todosClientes: 'All clients',
    todosSitios: 'All sites',
    todosRoles: 'All roles',
    buscar: 'Search by name or email…',
    colContacto: 'Contact',
    colCliente: 'Client / Condo',
    colSitio: 'Site',
    colActividad: 'Last activity',
    colActividadDetalle: 'Activity',
    conversar: 'Chat',
    conversaciones: 'conversations',
    tickets: 'tickets',
    sinResultados: 'No contacts match the filters.',
    iniciarConversacion: 'Start conversation',
    convRecientes: 'Recent conversations',
    ticketsSec: 'Tickets',
    sinConversaciones: 'No conversations yet.',
    sinTickets: 'No tickets yet.',
    cerrar: 'Close panel',
  },
} as const;

export default function ContactosPage() {
  const { agent } = useAuth();
  const idioma: Idioma = agent?.idioma ?? 'es';
  const m = M[idioma];
  const router = useRouter();
  const { siteId: siteGlobal } = useSiteFilter();

  // Con el panel del menú fijo, el cliente se elige ahí.
  const [clientId, setClientId] = useSectionView('/contactos');
  const panelFijo = usePanelFixed();
  const t = useT();
  const [siteLocal, setSiteLocal] = useState('');
  const [rol, setRol] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [selId, setSelId] = useState<string | null>(null);

  // El dropdown local refina; si no se elige nada, manda el filtro global del Shell.
  const siteEfectivo = siteLocal || siteGlobal;

  const { todos, filtrados } = useContacts({
    clientId: clientId || null,
    siteId: siteEfectivo || null,
    rol: rol || null,
    busqueda,
  });
  const clients = useClients();
  const sites = useSites();
  const todosLosClientes = t('nav.op.contactosTodos');
  useSectionOptions(
    '/contactos',
    useMemo(
      () => [
        { value: '', icon: 'group', label: todosLosClientes },
        ...clients.map((c) => ({ value: c.id, icon: 'apartment', label: c.data.nombre })),
      ],
      [clients, todosLosClientes],
    ),
  );

  const siteNombre = useMemo(
    () => Object.fromEntries(sites.map((s) => [s.id, s.data.nombre])),
    [sites],
  );
  const clientNombre = useMemo(
    () => Object.fromEntries(clients.map((c) => [c.id, c.data.nombre])),
    [clients],
  );
  const roles = useMemo(
    () => [...new Set(todos.map((c) => c.data.rol).filter((r): r is string => !!r))].sort(),
    [todos],
  );

  const sel = filtrados.find((c) => c.id === selId) ?? null;

  // "Conversar": asegura la conversación de agente del contacto (reusa la
  // activa o abre un segmento nuevo) y la abre en el inbox vía deep-link.
  const [abriendo, setAbriendo] = useState(false);
  async function conversar(c: Row<Contact>) {
    if (!agent || abriendo) return;
    setAbriendo(true);
    try {
      const convId = await ensureAgentConversation({
        contactId: c.id,
        contactNombre: c.data.nombre,
        siteId: c.data.siteId,
        clientId: c.data.clientId,
        clientNombre: c.data.clientId ? clientNombre[c.data.clientId] : undefined,
        uid: agent.uid,
        nombreAgente: agent.perfil?.nombre ?? agent.user.email ?? 'Agente',
      });
      router.push(`/inbox?c=${convId}`);
    } finally {
      setAbriendo(false);
    }
  }

  return (
    <div className="flex h-full">
      <div className="tb-page min-w-0 flex-1">
        <div className="mb-5">
          <PageHero icon="group" title={m.titulo} detail={m.dirAutoHint} />
        </div>
        <section className="tb-card">
          <h2 className="tb-card-title">
            {m.guardados}
            <span className="tb-count">{todos.length.toLocaleString(idioma === 'es' ? 'es-CR' : 'en-US')}</span>
          </h2>
          <div className="tb-toolbar">
            {!panelFijo && (
              <Filtro label={m.todosClientes} value={clientId} onChange={setClientId}>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.data.nombre}
                  </option>
                ))}
              </Filtro>
            )}
            <Filtro
              label={siteGlobal ? (siteNombre[siteGlobal] ?? siteGlobal) : m.todosSitios}
              value={siteLocal}
              onChange={setSiteLocal}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.data.nombre}
                </option>
              ))}
            </Filtro>
            <Filtro label={m.todosRoles} value={rol} onChange={setRol}>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {capitalizar(r)}
                </option>
              ))}
            </Filtro>
            <div className="tb-search">
              <span aria-hidden className="msr">
                search
              </span>
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder={m.buscar}
                aria-label={m.buscar}
              />
            </div>
          </div>
          {filtrados.length === 0 ? (
            <div className="tb-empty">
              <span aria-hidden className="msr">
                group
              </span>
              {m.sinResultados}
            </div>
          ) : (
            <table className="tb-table tb-plain">
              <thead>
                <tr>
                  <th>{m.colContacto}</th>
                  <th>{m.colCliente}</th>
                  <th>{m.colSitio}</th>
                  <th>{m.colActividad}</th>
                  {!sel && <th>{m.colActividadDetalle}</th>}
                  {!sel && <th className="tb-actions" />}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((c) => (
                  <ContactRow
                    key={c.id}
                    contact={c}
                    activo={c.id === selId}
                    corta={!!sel}
                    siteNombre={siteNombre[c.data.siteId] ?? capitalizar(c.data.siteId)}
                    clientNombre={c.data.clientId ? (clientNombre[c.data.clientId] ?? c.data.clientId) : '—'}
                    m={m}
                    onSelect={() => setSelId(c.id === selId ? null : c.id)}
                    onConversar={() => void conversar(c)}
                  />
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      {sel && (
        <>
          {/* Backdrop del panel overlay (solo móvil/tablet) */}
          <div
            className="fixed inset-0 z-30 bg-black/40 lg:hidden"
            onClick={() => setSelId(null)}
            aria-hidden
          />
          <ContactPanel
            contact={sel}
            siteNombre={siteNombre[sel.data.siteId] ?? capitalizar(sel.data.siteId)}
            idioma={idioma}
            m={m}
            onClose={() => setSelId(null)}
            onConversar={() => void conversar(sel)}
          />
        </>
      )}
    </div>
  );
}

type Msgs = (typeof M)[Idioma];

function ContactRow({
  contact,
  activo,
  corta,
  siteNombre,
  clientNombre,
  m,
  onSelect,
  onConversar,
}: {
  contact: Row<Contact>;
  activo: boolean;
  /** Next to the open panel, which already has what the last two columns say. */
  corta: boolean;
  siteNombre: string;
  clientNombre: string;
  m: Msgs;
  onSelect(): void;
  onConversar(): void;
}) {
  const c = contact.data;
  return (
    <tr onClick={onSelect} className={activo ? '[&>td]:!bg-navy/5' : ''}>
      <td className="tb-main">
        <div className="tb-item">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-navy/10 text-[13px] font-semibold text-navy">
            {iniciales(c.nombre)}
          </span>
          <span className="tb-item-text">
            <span className="tb-item-name">{c.nombre}</span>
            {c.email && <span className="tb-item-meta [overflow-wrap:anywhere]">{c.email}</span>}
          </span>
        </div>
      </td>
      <td data-label={m.colCliente}>{clientNombre}</td>
      <td data-label={m.colSitio}>{siteNombre}</td>
      <td data-label={m.colActividad}>{fmtRelativo(c.lastActivity)}</td>
      {!corta && (
      <>
      <td data-label={m.colActividadDetalle}>
        {c.conversacionesCount ?? 0} {m.conversaciones} · {c.ticketsCount ?? 0} {m.tickets}
      </td>
      <td className="tb-actions">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onConversar();
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-navy/10 px-3.5 text-[13px] font-semibold text-navy transition-colors hover:bg-navy/20"
        >
          <span aria-hidden className="msr text-[17px]">
            chat
          </span>
          {m.conversar}
        </button>
      </td>
      </>
      )}
    </tr>
  );
}

function Filtro({
  label,
  value,
  onChange,
  children,
}: {
  /** What no choice means, like "All sites". */
  label: string;
  value: string;
  onChange(v: string): void;
  children: React.ReactNode;
}) {
  return (
    <div className="tb-select">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">{label}</option>
        {children}
      </select>
      <span aria-hidden className="msr">
        expand_more
      </span>
    </div>
  );
}

function ContactPanel({
  contact,
  siteNombre,
  idioma,
  m,
  onClose,
  onConversar,
}: {
  contact: Row<Contact>;
  siteNombre: string;
  idioma: Idioma;
  m: Msgs;
  onClose(): void;
  onConversar(): void;
}) {
  const c = contact.data;
  const convs = useContactConversations(contact.id);
  const tickets = useContactTickets(contact.id);
  const [ticket, setTicket] = useState<Row<Ticket> | null>(null);

  return (
    <aside className="chat-card-side fixed inset-y-0 right-0 z-40 w-full max-w-sm flex-none overflow-y-auto bg-white pb-6 shadow-2xl lg:static lg:z-auto lg:w-[320px]">
      {/* Franja plum tras el status bar del teléfono (texto iOS en blanco). */}
      <div className="lg:hidden bg-navy-deep h-[env(safe-area-inset-top)]" />
      <div className="relative">
        <PanelProfile
          avatar={iniciales(c.nombre)}
          nombre={c.nombre}
          detalle={c.email}
          chips={[...(c.rol ? [capitalizar(c.rol)] : []), siteNombre]}
        />
        <button
          onClick={onClose}
          title={m.cerrar}
          aria-label={m.cerrar}
          className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-chat-name hover:bg-black/5"
        >
          <span className="msr text-[22px]">close</span>
        </button>
      </div>
      <div className="px-4 pt-5">
        <button
          onClick={onConversar}
          className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-navy px-4 text-[14px] font-semibold text-white transition-colors hover:bg-navy-light"
        >
          <span aria-hidden className="msr text-[18px]">chat</span>
          {m.iniciarConversacion}
        </button>
      </div>

      <PanelSection title={m.convRecientes} count={convs.length || undefined}>
        {convs.length === 0 && <div className="text-[13px] text-chat-name">{m.sinConversaciones}</div>}
        <div className="flex flex-col gap-2">
          {convs.map((cv) => (
            <div key={cv.id} className="rounded-2xl bg-cream-1 px-3 py-2.5 text-chat-name">
              <div className="flex items-baseline gap-2">
                <span className="flex-1 truncate text-[13.5px] font-medium">{cv.data.clientNombre ?? siteNombre}</span>
                <span className="flex-none text-[12px]">{fmtRelativo(cv.data.updatedAt)}</span>
              </div>
              <div className="mt-0.5 truncate text-[12.5px]">
                {cv.data.lastMessage
                  ? `${cv.data.lastMessage.senderNombre ? firstName(cv.data.lastMessage.senderNombre) + ': ' : ''}${cv.data.lastMessage.texto}`
                  : '—'}
              </div>
            </div>
          ))}
        </div>
      </PanelSection>

      <PanelSection title={m.ticketsSec} count={tickets.length || undefined}>
        {tickets.length === 0 && <div className="text-[13px] text-chat-name">{m.sinTickets}</div>}
        <div className="flex flex-col gap-2">
          {tickets.map((tk) => (
            <TicketCard key={tk.id} tk={tk} idioma={idioma} onClick={() => setTicket(tk)} />
          ))}
        </div>
      </PanelSection>
      {ticket && <TicketDetailModal ticket={ticket} onClose={() => setTicket(null)} />}
    </aside>
  );
}
