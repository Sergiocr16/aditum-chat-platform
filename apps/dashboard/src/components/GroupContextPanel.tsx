'use client';

import { useMemo, useState } from 'react';
import type { Client, Conversation, Group, Ticket } from '@aditum-chat/shared';
import { categoryLabel, ticketStatusLabels } from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { InvestigationsButton } from './InvestigationsButton';
import { capitalizar, ConvHistorialRow, PanelLista, PanelProfile, PanelSection, TicketCard } from './PanelLista';
import {
  fmtFecha,
  iniciales,
  useClientTickets,
  useDoc,
  useResolvedGroupConversations,
  type Row,
} from '@/lib/data';
import { toggleClientTag, toggleGroupTag, useTags } from '@/lib/data-tags';
import { ConvertTicketModal } from './ConvertTicketModal';
import { GroupClientsList } from './GroupClientsList';
import { EtiquetasBlock } from './TagAssign';
import { TicketDetailModal } from './TicketDetailModal';

/**
 * Panel de contexto para conversaciones de EQUIPO (grupo). En vez de un residente
 * muestra la organización: condominios que administra, participantes y tickets.
 */
export function GroupContextPanel({
  conv,
  width,
  onScrollToConversation,
  onTicketCreado,
  onOpenInvestigations,
  abierto,
  onClose,
  colapsado,
}: {
  conv: Row<Conversation>;
  width?: number;
  onScrollToConversation?(convId: string): void;
  onTicketCreado?(convId: string): void;
  /** Opens the Investigar panel on this chat's list. */
  onOpenInvestigations?(): void;
  /** Mobile drawer: open state + close callback (below lg; static panel at lg+). */
  abierto?: boolean;
  onClose?(): void;
  /** Escritorio: oculta el panel (el drawer móvil sigue funcionando). */
  colapsado?: boolean;
}) {
  const { agent } = useAuth();
  const t = useT();
  const c = conv.data;
  const group = useDoc<Group>(c.groupId ? `groups/${c.groupId}` : null);
  const client = useDoc<Client>(c.clientId ? `clients/${c.clientId}` : null);
  const siteTags = useTags(c.siteId);
  const tickets = useClientTickets(c.clientId ?? null);
  const anteriores = useResolvedGroupConversations(c.groupId ?? null);
  const idioma = agent?.idioma ?? 'es';
  const [ticketSel, setTicketSel] = useState<Row<Ticket> | null>(null);
  const [convConvertir, setConvConvertir] = useState<Row<Conversation> | null>(null);
  const [menuConv, setMenuConv] = useState<string | null>(null);
  const ticketsPorConv = useMemo(() => {
    const m = new Map<string, Row<Ticket>[]>();
    for (const tk of tickets) {
      const cid = tk.data.conversationId;
      if (cid) (m.get(cid) ?? m.set(cid, []).get(cid)!).push(tk);
    }
    return m;
  }, [tickets]);

  const asignadas = new Set(client?.data.tags ?? []);
  const groupTags = new Set(group?.data.tags ?? []);
  const participantes = Object.entries(c.participantesInfo ?? {});
  const clienteMeta = client
    ? [
        client.data.ubicacion,
        client.data.filiales ? `${client.data.filiales} filiales` : null,
        client.data.plan ? `Plan ${client.data.plan}` : null,
        client.data.clienteDesde ? `cliente desde ${client.data.clienteDesde}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <aside
      className={`${abierto ? 'flex' : 'hidden'} ${colapsado ? 'lg:hidden' : 'lg:flex'} fixed inset-y-0 right-0 z-40 w-full max-w-sm shadow-2xl lg:static lg:z-auto lg:w-[400px] lg:max-w-none chat-card-side flex-col flex-none lg:shrink bg-white overflow-y-auto pb-6`}
      style={width ? { width } : undefined}
    >
      {/* Franja plum tras el status bar del teléfono (texto iOS en blanco). */}
      <div className="lg:hidden flex-none bg-navy-deep h-[env(safe-area-inset-top)]" />
      {/* Identidad del equipo */}
      <PanelProfile
        avatar={<span className="msr text-[32px]">groups</span>}
        nombre={c.groupName ?? c.clientNombre ?? t('ctx.equipo')}
        detalle={t('ctx.equipo')}
        chips={[capitalizar(c.siteId)]}
        onClose={onClose}
      />

      {/* Condominios que administra el grupo: conteo + lista desplegable. */}
      {(group?.data.clients?.length ?? 0) > 0 && (
        <PanelSection title={t('ctx.groupClients')} count={group!.data.clients.length}>
          <GroupClientsList
            clients={group!.data.clients}
            label={t('ctx.groupClientsCount', { n: group!.data.clients.length })}
          />
        </PanelSection>
      )}

      {/* Etiquetas del grupo */}
      {c.groupId && (
        <PanelSection title={t('ctx.etiquetas')} count={groupTags.size || undefined}>
          <EtiquetasBlock
            siteTags={siteTags}
            asignados={groupTags}
            onToggle={(id, add) => {
              if (c.groupId) toggleGroupTag(c.groupId, id, add);
            }}
            addLabel={t('ctx.agregarEtiqueta')}
            emptyLabel={t('ctx.sinEtiquetasSitio')}
          />
        </PanelSection>
      )}

      {/* Cliente / condominio (conversaciones legacy clavadas a un cliente) */}
      {client && clienteMeta && (
        <PanelSection title={t('ctx.cliente')}>
          <div className="rounded-2xl bg-cream-1 p-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-navy/10 text-navy">
                <span className="msr text-[19px]">apartment</span>
              </span>
              <span className="min-w-0 text-[13.5px] font-medium leading-[18px] text-chat-name">
                {client.data.nombre}
              </span>
            </div>
            <div className="mt-2 text-[12.5px] leading-relaxed text-chat-name">{clienteMeta}</div>
          </div>
        </PanelSection>
      )}

      {/* Etiquetas del condominio (solo si la conversación tiene cliente) */}
      {c.clientId && (
        <PanelSection title={t('ctx.etiquetas')} count={asignadas.size || undefined}>
          <EtiquetasBlock
            siteTags={siteTags}
            asignados={asignadas}
            onToggle={(id, add) => {
              if (c.clientId) toggleClientTag(c.clientId, id, add);
            }}
            addLabel={t('ctx.agregarEtiqueta')}
            emptyLabel={t('ctx.sinEtiquetasSitio')}
          />
        </PanelSection>
      )}

      <InvestigationsButton onOpen={onOpenInvestigations} />

      {/* Tickets del condominio — clic abre el detalle */}
      {tickets.length > 0 && (
        <PanelSection title={t('ctx.ticketsCliente')} count={tickets.length}>
          <PanelLista
            items={tickets}
            idioma={idioma}
            keyDe={(tk) => tk.id}
            filtroDe={(tk) => tk.data.estado}
            etiquetaFiltro={(k) => ticketStatusLabels[idioma][k as Ticket['estado']]}
            render={(tk) => <TicketCard tk={tk} idioma={idioma} onClick={() => setTicketSel(tk)} />}
          />
        </PanelSection>
      )}

      {/* Conversaciones anteriores del equipo — clic abre el segmento completo */}
      {anteriores.length > 0 && (
        <PanelSection title={t('inbox.convAnteriores')} count={anteriores.length}>
          <PanelLista
            items={anteriores}
            idioma={idioma}
            keyDe={(cv) => cv.id}
            filtroDe={(cv) => cv.data.categoria || undefined}
            etiquetaFiltro={(k) => categoryLabel(k, idioma)}
            filtroSelect
            render={(cv) => (
              <ConvHistorialRow
                cv={cv}
                idioma={idioma}
                tickets={ticketsPorConv.get(cv.id) ?? []}
                abierto={menuConv === cv.id}
                onMenu={() => setMenuConv((p) => (p === cv.id ? null : cv.id))}
                onAbrir={() => onScrollToConversation?.(cv.id)}
                onCrearTicket={() => {
                  setConvConvertir(cv);
                  setMenuConv(null);
                }}
                onVerTicket={(tk) => {
                  setTicketSel(tk);
                  setMenuConv(null);
                }}
                verCompleta={t('inbox.verCompleta')}
              />
            )}
          />
        </PanelSection>
      )}

      {/* Participantes del equipo */}
      {participantes.length > 0 && (
        <PanelSection title={t('ctx.participantes')} count={participantes.length}>
          <div className="flex flex-col gap-3 rounded-2xl bg-cream-1 p-3">
            {participantes.map(([id, p]) => (
              <div key={id} className="flex items-center gap-2.5">
                <div
                  className={`h-9 w-9 rounded-full flex-none flex items-center justify-center text-[12px] font-semibold ${
                    p.tipo === 'agent' ? 'bg-navy text-white' : 'bg-navy/10 text-navy'
                  }`}
                >
                  {iniciales(p.nombre)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13.5px] font-medium text-chat-name">{p.nombre}</div>
                  <div className="truncate text-[12px] text-chat-name">
                    {p.tipo === 'agent' ? 'Soporte' : (p.rol ?? '—')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </PanelSection>
      )}

      {ticketSel && <TicketDetailModal ticket={ticketSel} onClose={() => setTicketSel(null)} />}
      {convConvertir && (
        <ConvertTicketModal
          conv={convConvertir}
          onClose={() => setConvConvertir(null)}
          onCreado={() => onTicketCreado?.(convConvertir.id)}
        />
      )}
    </aside>
  );
}
