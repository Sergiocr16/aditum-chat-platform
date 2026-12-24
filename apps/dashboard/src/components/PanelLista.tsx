'use client';

import { useMemo, useState } from 'react';
import type { Conversation, Idioma, Ticket } from '@aditum-chat/shared';
import { categoryLabel, formatTicketNumber } from '@aditum-chat/shared';
import { fmtFecha, type Row } from '@/lib/data';
import { PrioridadChip, TicketEstadoChip } from './chips';

/** A section of the context panel: its title, how many it has, and what it holds. */
export function PanelSection({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="px-4 pt-5">
      <h3 className="mb-2.5 flex items-center gap-2 text-[13.5px] font-semibold leading-[18px] text-chat-name">
        {title}
        {count != null && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-navy/10 px-1.5 text-[11px] font-semibold text-navy">
            {count}
          </span>
        )}
      </h3>
      {children}
    </section>
  );
}

/** Who the chat is with, at the top of the panel. */
export function PanelProfile({
  avatar,
  nombre,
  detalle,
  chips,
  onClose,
}: {
  avatar: React.ReactNode;
  nombre: string;
  detalle?: string;
  chips: string[];
  /** Only the phone's drawer has it. */
  onClose?(): void;
}) {
  return (
    <div className="relative flex flex-col items-center px-4 pt-6 text-center">
      <div className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-navy text-[22px] font-semibold text-white">
        {avatar}
      </div>
      <div className="mt-3 max-w-full truncate text-[17px] font-semibold leading-tight text-chat-name">{nombre}</div>
      {detalle && <div className="mt-1 max-w-full truncate text-[13px] text-chat-name">{detalle}</div>}
      <div className="mt-3 flex flex-wrap justify-center gap-1.5">
        {chips.map((c) => (
          <span key={c} className="rounded-full bg-navy/10 px-2.5 py-1 text-[11.5px] font-medium text-navy">
            {c}
          </span>
        ))}
      </div>
      {onClose && (
        <button
          onClick={onClose}
          title="Cerrar"
          aria-label="Cerrar"
          className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full text-chat-name hover:bg-black/5 lg:hidden"
        >
          <span className="msr text-[22px]">close</span>
        </button>
      )}
    </div>
  );
}

/** "app-aditum" → "App Aditum". */
export function capitalizar(texto: string): string {
  return texto.replace(/-/g, ' ').replace(/(^|\s)\p{L}/gu, (l) => l.toUpperCase());
}

/**
 * Lista del panel de contexto con: filtro por tipo (chips) y paginación
 * "ver más" (el scroll es el del panel). Se usa para conversaciones anteriores y
 * tickets previos, en el panel de residente y el de equipo.
 */
export function PanelLista<T>({
  items,
  keyDe,
  render,
  filtroDe,
  etiquetaFiltro,
  filtroSelect,
  idioma,
  pageSize = 6,
  gap = 'gap-2',
}: {
  items: T[];
  keyDe(item: T): string;
  render(item: T): React.ReactNode;
  /** Clave de filtro por ítem (categoría, estado…). Omitir = sin filtro. */
  filtroDe?(item: T): string | undefined;
  /** Etiqueta legible de una clave de filtro. */
  etiquetaFiltro?(key: string): string;
  /** Filtro como dropdown (select) en vez de chips (útil con muchas opciones). */
  filtroSelect?: boolean;
  idioma: Idioma;
  pageSize?: number;
  /** Separación entre ítems (más aire para cards). */
  gap?: string;
}) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const [visibles, setVisibles] = useState(pageSize);

  const claves = useMemo(() => {
    if (!filtroDe) return [];
    const s = new Set<string>();
    for (const it of items) {
      const k = filtroDe(it);
      if (k) s.add(k);
    }
    return [...s];
  }, [items, filtroDe]);

  const filtrados = useMemo(
    () => (filtro && filtroDe ? items.filter((i) => filtroDe(i) === filtro) : items),
    [items, filtro, filtroDe],
  );
  const mostrados = filtrados.slice(0, visibles);

  const reset = (k: string | null) => {
    setFiltro(k);
    setVisibles(pageSize);
  };

  return (
    <div className="flex flex-col gap-2">
      {claves.length > 1 &&
        (filtroSelect ? (
          <select
            value={filtro ?? ''}
            onChange={(e) => reset(e.target.value || null)}
            className="w-full rounded-xl border-0 bg-cream-1 px-3 py-2 text-[13px] text-chat-name outline-none focus:ring-2 focus:ring-navy/40"
          >
            <option value="">{idioma === 'es' ? 'Todas las categorías' : 'All categories'}</option>
            {claves.map((k) => (
              <option key={k} value={k}>
                {etiquetaFiltro ? etiquetaFiltro(k) : k}
              </option>
            ))}
          </select>
        ) : (
          <div className="mb-0.5 flex flex-wrap gap-1.5">
            <Chip active={!filtro} onClick={() => reset(null)}>
              {idioma === 'es' ? 'Todas' : 'All'}
            </Chip>
            {claves.map((k) => (
              <Chip key={k} active={filtro === k} onClick={() => reset(k)}>
                {etiquetaFiltro ? etiquetaFiltro(k) : k}
              </Chip>
            ))}
          </div>
        ))}
      <div className={`flex flex-col ${gap}`}>
        {mostrados.map((it) => (
          <div key={keyDe(it)}>{render(it)}</div>
        ))}
      </div>
      {filtrados.length > visibles && (
        <button
          onClick={() => setVisibles((v) => v + pageSize)}
          className="self-start text-[12.5px] font-semibold text-navy hover:underline px-1"
        >
          {idioma === 'es' ? 'Ver más' : 'Show more'} ({filtrados.length - visibles})
        </button>
      )}
    </div>
  );
}

/**
 * Fila del historial de conversaciones resueltas: categoría, CSAT, fecha, y un
 * menú (3 puntos) con "Crear ticket" + los tickets ya asociados (puede haber
 * varios). El menú se expande inline para no cortarse con el scroll del panel.
 */
export function ConvHistorialRow({
  cv,
  idioma,
  tickets,
  abierto,
  onMenu,
  onAbrir,
  onCrearTicket,
  onVerTicket,
  verCompleta,
}: {
  cv: Row<Conversation>;
  idioma: Idioma;
  tickets: Row<Ticket>[];
  abierto: boolean;
  onMenu(): void;
  onAbrir(): void;
  onCrearTicket(): void;
  onVerTicket(tk: Row<Ticket>): void;
  verCompleta: string;
}) {
  return (
    <div className="rounded-2xl bg-cream-1 transition-colors hover:bg-cream-2">
      <div className="group flex items-center">
        <button
          onClick={onAbrir}
          title={verCompleta}
          className="flex-1 min-w-0 rounded-2xl py-3 pl-3 pr-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-navy/40"
        >
          <div className="flex items-center gap-2">
            {/* Las conversaciones del canal bot se diferencian de las de agente. */}
            {cv.data.subcanal === 'bot' ? (
              <>
                <span className="msr text-[18px] text-ai flex-none">smart_toy</span>
                <span className="flex-none text-[13px] font-medium text-chat-name">
                  Bot
                </span>
              </>
            ) : (
              <>
                <span className="msr text-[18px] text-navy flex-none">
                  forum
                </span>
                <span className="truncate text-[13px] font-medium text-chat-name">
                  {categoryLabel(cv.data.categoria, idioma) || '—'}
                </span>
              </>
            )}
            <EstrellasCsat rating={cv.data.csatRating} />
            {tickets.length > 0 && (
              <span
                className="msr text-[16px] text-navy flex-none"
                title={`${tickets.length} ticket(s)`}
              >
                confirmation_number
              </span>
            )}
            <span className="ml-auto flex-none text-[12px] text-chat-name">
              {fmtFecha(cv.data.resueltaAt ?? cv.data.updatedAt)}
            </span>
          </div>
        </button>
        <button
          onClick={onMenu}
          aria-label={idioma === 'es' ? 'Opciones' : 'Options'}
          className={`mr-1.5 flex h-8 w-8 flex-none items-center justify-center rounded-full hover:bg-black/5 ${
            abierto ? 'text-navy' : 'text-chat-name'
          }`}
        >
          <span className="msr text-[19px]">more_vert</span>
        </button>
      </div>
      {abierto && (
        <div className="px-2 pb-2 pt-0.5 flex flex-col gap-0.5">
          <button
            onClick={onCrearTicket}
            className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-chat-name hover:bg-black/5"
          >
            <span className="msr text-[15px] text-navy">add</span>
            {idioma === 'es' ? 'Crear ticket para la conversación' : 'Create ticket for this conversation'}
          </button>
          {tickets.map((tk) => (
            <button
              key={tk.id}
              onClick={() => onVerTicket(tk)}
              className="flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[13px] text-chat-name hover:bg-black/5"
            >
              <span className="msr text-[17px] flex-none">confirmation_number</span>
              <span className="font-mono text-[12px] font-semibold flex-none">
                {formatTicketNumber(tk.data.numero)}
              </span>
              <span className="truncate">{tk.data.asunto}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Ticket como card: número y fecha, asunto, asignado, estado y prioridad. */
export function TicketCard({
  tk,
  idioma,
  onClick,
}: {
  tk: Row<Ticket>;
  idioma: Idioma;
  onClick(): void;
}) {
  return (
    <button
      onClick={onClick}
      className="w-full rounded-2xl bg-cream-1 px-3 py-2.5 text-left outline-none transition-colors hover:bg-cream-2 focus-visible:ring-2 focus-visible:ring-navy/40"
    >
      <div className="flex items-center gap-1.5 text-[12px] text-chat-name">
        <span className="font-mono font-semibold text-navy">{formatTicketNumber(tk.data.numero)}</span>
        <span className="ml-auto flex-none">{fmtFecha(tk.data.updatedAt)}</span>
      </div>
      <div className="mt-1 line-clamp-2 text-[13.5px] font-medium leading-[18px] text-chat-name">{tk.data.asunto}</div>
      {tk.data.asignadoNombre && (
        <div className="mt-1 flex items-center gap-1 text-[12px] text-chat-name">
          <span aria-hidden className="msr text-[15px]">person</span>
          <span className="truncate">{tk.data.asignadoNombre}</span>
        </div>
      )}
      {/* The low-priority chip is gray elsewhere; in this panel all text is black. */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5 [&_.text-warm-gray]:!text-chat-name">
        <TicketEstadoChip estado={tk.data.estado} idioma={idioma} />
        <PrioridadChip prioridad={tk.data.prioridad} idioma={idioma} />
      </div>
    </button>
  );
}

/** Calificación CSAT compacta, formato "4 ★" (número + una estrella). */
export function EstrellasCsat({ rating }: { rating?: number }) {
  if (!rating) return null;
  const n = Number.isInteger(rating) ? rating : Number(rating.toFixed(1));
  return (
    <span
      className="inline-flex items-center gap-0.5 flex-none text-[10.5px] font-bold"
      style={{ color: '#E3A93C' }}
      title={`CSAT ${n}/5`}
      aria-label={`CSAT ${n}/5`}
    >
      {n}
      <span className="msr text-[12px] leading-none" style={{ fontVariationSettings: "'FILL' 1" }}>
        star
      </span>
    </span>
  );
}

function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick(): void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-[12px] font-medium transition-colors ${
        active ? 'bg-navy text-white' : 'bg-cream-1 text-chat-name hover:bg-cream-2'
      }`}
    >
      {children}
    </button>
  );
}
