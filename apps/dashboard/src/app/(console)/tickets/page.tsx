'use client';

// Módulo Tickets: la lista estándar de Aditum App (`.tb-*` en globals.css) + modal de detalle (1n).

import { useEffect, useMemo, useState } from 'react';
import type { Idioma, Ticket, TicketPriority, TicketStatus } from '@aditum-chat/shared';
import {
  formatTicketNumber,
  makeT,
  ticketPriorityLabels,
  ticketStatusLabels,
} from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { usePanelFixed, useSectionView } from '@/lib/nav';
import { useSiteFilter } from '@/components/Shell';
import { useSites, useTeam, useTickets, type Row } from '@/lib/data';
import { PrioridadChip, SlaChip, TicketEstadoChip } from '@/components/chips';
import { TicketDetailModal } from '@/components/TicketDetailModal';

const M = {
  es: {
    estado: 'Estado',
    prioridad: 'Prioridad',
    agente: 'Agente',
    todos: 'Todos',
    todas: 'Todas',
    buscar: 'Buscá por asunto o número…',
    sinAsignar: 'Sin asignar',
    vacio: 'No hay tickets que coincidan con los filtros',
  },
  en: {
    estado: 'Status',
    prioridad: 'Priority',
    agente: 'Agent',
    todos: 'All',
    todas: 'All',
    buscar: 'Search by subject or number…',
    sinAsignar: 'Unassigned',
    vacio: 'No tickets match the filters',
  },
} satisfies Record<Idioma, Record<string, string>>;

const ESTADOS: TicketStatus[] = ['abierto', 'en_progreso', 'en_desarrollo', 'resuelto', 'pendiente'];
const PRIORIDADES: TicketPriority[] = ['alta', 'media', 'baja'];
const POR_PAGINA = 20;
/** `useTickets` no trae más que esto: con la lista llena, el total real puede ser mayor. */
const MAX_CARGADOS = 100;

export default function TicketsPage() {
  const { agent } = useAuth();
  const t = useT();
  const { siteId } = useSiteFilter();
  const idioma: Idioma = agent?.idioma ?? 'es';
  const m = useMemo(() => makeT(M, idioma), [idioma]);

  // Con el panel del menú fijo, el estado se elige ahí.
  const [estado, setEstado] = useSectionView('/tickets');
  const panelFijo = usePanelFixed();
  const [prioridad, setPrioridad] = useState('');
  const [agenteId, setAgenteId] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [cuantos, setCuantos] = useState(POR_PAGINA);
  const [sel, setSel] = useState<Row<Ticket> | null>(null);
  useEffect(() => setCuantos(POR_PAGINA), [estado, prioridad, agenteId, busqueda, siteId]);

  const tickets = useTickets({
    estado: estado || undefined,
    prioridad: prioridad || undefined,
    asignadoA: agenteId || undefined,
    siteId: siteId ?? undefined,
  });
  const team = useTeam();
  const sites = useSites();
  const siteNombre = useMemo(
    () => Object.fromEntries(sites.map((s) => [s.id, s.data.nombre])),
    [sites],
  );

  // Búsqueda client-side por asunto o número (#TK-0042, TK-0042, 42…).
  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return tickets;
    return tickets.filter(
      (tk) =>
        tk.data.asunto.toLowerCase().includes(q) ||
        formatTicketNumber(tk.data.numero).toLowerCase().includes(q) ||
        String(tk.data.numero).includes(q.replace(/^#?tk-?0*/i, '')),
    );
  }, [tickets, busqueda]);

  const visibles = filtrados.slice(0, cuantos);
  const total = `${filtrados.length}${tickets.length >= MAX_CARGADOS ? '+' : ''}`;
  const hayFiltros = !!(estado || prioridad || agenteId || busqueda.trim());

  return (
    <div className="tb-page">
      <header className="tb-hero">
        <span aria-hidden className="msr tb-hero-badge">
          confirmation_number
        </span>
        <div className="min-w-0">
          <span className="tb-hero-eyebrow">{t('tickets.seccion')}</span>
          <h1 className="tb-hero-title">{t('tickets.titulo')}</h1>
        </div>
      </header>

      <section className="tb-card">
        <h2 className="tb-card-title">
          {t('tickets.registrados')}
          {filtrados.length > 0 && <span className="tb-count">{total}</span>}
        </h2>

        <div className="tb-toolbar">
          {!panelFijo && (
            <Filtro label={m('estado')} todos={m('todos')} value={estado} onChange={setEstado}>
              {ESTADOS.map((es) => (
                <option key={es} value={es}>
                  {ticketStatusLabels[idioma][es]}
                </option>
              ))}
            </Filtro>
          )}
          <Filtro label={m('prioridad')} todos={m('todas')} value={prioridad} onChange={setPrioridad}>
            {PRIORIDADES.map((p) => (
              <option key={p} value={p}>
                {ticketPriorityLabels[idioma][p]}
              </option>
            ))}
          </Filtro>
          <Filtro label={m('agente')} todos={m('todos')} value={agenteId} onChange={setAgenteId}>
            {team
              .filter((x) => x.data.activo)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.data.nombre}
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
              placeholder={m('buscar')}
              aria-label={m('buscar')}
            />
          </div>
        </div>

        {visibles.length === 0 ? (
          <div className="tb-empty">
            <span aria-hidden className="msr">
              {hayFiltros ? 'search_off' : 'confirmation_number'}
            </span>
            {hayFiltros ? m('vacio') : t('tickets.vacioLista')}
          </div>
        ) : (
          <>
            {/* En pantallas angostas cada fila se ve como una ficha (solo CSS): `data-label` es su etiqueta. */}
            <table className="tb-table">
              <thead>
                <tr>
                  <th>{t('tickets.col.ticket')}</th>
                  <th>{t('tickets.col.cliente')}</th>
                  <th>{t('tickets.col.sitio')}</th>
                  <th>{t('tickets.col.agente')}</th>
                  <th>{t('tickets.col.prioridad')}</th>
                  <th>{t('tickets.col.sla')}</th>
                  <th>{t('tickets.col.estado')}</th>
                  <th className="tb-actions">{t('tickets.col.acciones')}</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((tk) => (
                  <tr key={tk.id} onClick={() => setSel(tk)}>
                    <td className="tb-main">
                      <div className="tb-item">
                        <span aria-hidden className="msr tb-item-icon">
                          confirmation_number
                        </span>
                        <span className="tb-item-text">
                          <span className="tb-item-name">{tk.data.asunto}</span>
                          <span className="tb-item-meta">
                            {formatTicketNumber(tk.data.numero)}
                            {tk.data.publico && (
                              <span
                                role="img"
                                aria-label={t('ticket.publico')}
                                title={t('ticket.publico')}
                                className="msr text-[14px]"
                              >
                                public
                              </span>
                            )}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td data-label={t('tickets.col.cliente')}>{tk.data.clientNombre ?? tk.data.groupName ?? '—'}</td>
                    <td data-label={t('tickets.col.sitio')}>{siteNombre[tk.data.siteId] ?? tk.data.siteId}</td>
                    <td data-label={t('tickets.col.agente')}>{tk.data.asignadoNombre || m('sinAsignar')}</td>
                    <td data-label={t('tickets.col.prioridad')}>
                      <PrioridadChip prioridad={tk.data.prioridad} idioma={idioma} />
                    </td>
                    <td data-label={t('tickets.col.sla')}>
                      <SlaChip sla={tk.data.sla} idioma={idioma} />
                    </td>
                    <td className="tb-status">
                      <TicketEstadoChip estado={tk.data.estado} idioma={idioma} />
                    </td>
                    <td className="tb-actions">
                      <button
                        type="button"
                        className="tb-icon-btn"
                        title={t('tickets.verDetalle')}
                        aria-label={`${t('tickets.verDetalle')}: ${formatTicketNumber(tk.data.numero)}`}
                      >
                        <span aria-hidden className="msr text-[22px]">
                          visibility
                        </span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="tb-pager">
              <span>{t('tickets.mostrando', { n: visibles.length, total })}</span>
              {visibles.length < filtrados.length && (
                <button type="button" className="tb-btn" onClick={() => setCuantos((n) => n + POR_PAGINA)}>
                  <span aria-hidden className="msr text-[20px]">
                    expand_more
                  </span>
                  {t('tickets.cargarMas')}
                </button>
              )}
            </div>
          </>
        )}
      </section>

      {sel && <TicketDetailModal ticket={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function Filtro({
  label,
  todos,
  value,
  onChange,
  children,
}: {
  label: string;
  todos: string;
  value: string;
  onChange(v: string): void;
  children: React.ReactNode;
}) {
  return (
    <div className="tb-select">
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
        <option value="">
          {label}: {todos}
        </option>
        {children}
      </select>
      <span aria-hidden className="msr">
        expand_more
      </span>
    </div>
  );
}
