'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ticketStatusLabels, type DashMsgKey, type Idioma, type TicketStatus } from '@aditum-chat/shared';

// The console's menu: its sections, and the options each one lists in the white panel. An option is a view of
// its page (a filter, a tab, a range), so which one is picked lives here, shared by the panel and the page.

export interface NavSection {
  href: string;
  icon: string;
  label: DashMsgKey;
  /** Only when the full name doesn't fit under the icon. */
  short?: DashMsgKey;
  admin?: boolean;
  ai?: boolean;
}

export const MAIN_SECTIONS: NavSection[] = [
  { href: '/inbox', icon: 'inbox', label: 'nav.inbox' },
  { href: '/tickets', icon: 'confirmation_number', label: 'nav.tickets' },
  { href: '/investigaciones', icon: 'troubleshoot', label: 'nav.investigaciones', short: 'nav.corto.investigaciones' },
  { href: '/contactos', icon: 'group', label: 'nav.contactos' },
  { href: '/bot', icon: 'smart_toy', label: 'nav.bot', admin: true, ai: true },
  { href: '/reportes', icon: 'monitoring', label: 'nav.reportes', admin: true },
];
export const SETTINGS_SECTION: NavSection = {
  href: '/configuracion',
  icon: 'settings',
  label: 'nav.config',
  short: 'nav.corto.config',
  admin: true,
};
export const sectionsFor = (isAdmin: boolean) =>
  [...MAIN_SECTIONS, SETTINGS_SECTION].filter((s) => !s.admin || isAdmin);

export interface NavOption {
  value: string;
  icon: string;
  label: string;
}

const TICKET_ICONS: Record<TicketStatus, string> = {
  abierto: 'radio_button_unchecked',
  en_progreso: 'autorenew',
  en_desarrollo: 'code',
  resuelto: 'check_circle',
  pendiente: 'schedule',
};

/** Contacts isn't here: its options are the clients, which its page adds with useSectionOptions. */
export function navOptions(t: (key: DashMsgKey) => string, idioma: Idioma): Record<string, NavOption[]> {
  const o = (value: string, icon: string, key: DashMsgKey): NavOption => ({ value, icon, label: t(key) });
  return {
    '/inbox': [
      o('todas', 'forum', 'inbox.filtro.todas'),
      o('mias', 'person', 'inbox.filtro.mias'),
      o('bot', 'smart_toy', 'inbox.filtro.bot'),
      o('equipos', 'groups', 'inbox.filtro.equipos'),
      o('sin_asignar', 'person_off', 'inbox.filtro.sinAsignar'),
      o('esperando', 'hourglass_empty', 'inbox.filtro.esperando'),
      o('resueltas', 'check_circle', 'inbox.filtro.resueltas'),
    ],
    '/tickets': [
      o('', 'confirmation_number', 'nav.op.ticketsTodos'),
      ...(Object.keys(TICKET_ICONS) as TicketStatus[]).map((s) => ({
        value: s,
        icon: TICKET_ICONS[s],
        label: ticketStatusLabels[idioma][s],
      })),
    ],
    '/investigaciones': [
      o('todas', 'list', 'inv.filtro.todas'),
      o('enCurso', 'autorenew', 'inv.filtro.enCurso'),
      o('confirmadas', 'verified', 'inv.filtro.confirmadas'),
      o('hipotesis', 'lightbulb', 'inv.filtro.hipotesis'),
      o('sinDeterminar', 'help', 'inv.filtro.sinDeterminar'),
      o('sinResultado', 'block', 'inv.filtro.sinResultado'),
    ],
    '/bot': [
      o('instrucciones', 'edit_note', 'nav.op.botInstrucciones'),
      o('kb', 'menu_book', 'nav.op.botKb'),
      o('codigo', 'code', 'nav.op.botCodigo'),
      o('identidad', 'badge', 'nav.op.botIdentidad'),
      o('saludo', 'waving_hand', 'nav.op.botSaludo'),
      o('comportamiento', 'tune', 'nav.op.botComportamiento'),
      o('probar', 'play_circle', 'nav.op.botProbar'),
    ],
    '/reportes': [
      o('7', 'date_range', 'nav.op.reportes7'),
      o('30', 'calendar_month', 'nav.op.reportes30'),
      o('90', 'event_note', 'nav.op.reportes90'),
    ],
    '/configuracion': [
      o('widget', 'widgets', 'nav.op.cfgWidget'),
      o('sla', 'timer', 'nav.op.cfgSla'),
      o('sitios', 'lan', 'nav.op.cfgSitios'),
      o('etiquetas', 'sell', 'nav.op.cfgEtiquetas'),
      o('equipo', 'manage_accounts', 'nav.op.cfgEquipo'),
      o('analizador', 'troubleshoot', 'nav.op.cfgAnalizador'),
    ],
  };
}

/** What each page shows until something is picked. The bot's options are places in its page, so none is. */
const DEFAULT_VIEW: Record<string, string> = {
  '/inbox': 'todas',
  '/tickets': '',
  '/investigaciones': 'todas',
  '/contactos': '',
  '/reportes': '30',
  '/configuracion': 'widget',
};

interface Pick {
  value: string;
  /** Grows with every pick, so picking the same option again still counts. */
  n: number;
}
interface NavViews {
  picks: Record<string, Pick>;
  pick(section: string, value: string): void;
  extra: Record<string, NavOption[]>;
  setExtra(section: string, options: NavOption[]): void;
  /** The panel is beside the page: its options are in view, so the page doesn't repeat them. */
  panelFixed: boolean;
  /** Where the inbox puts its chats: they're the panel's content there, not a column of their own. */
  slots: PanelSlots;
  setSlot(name: keyof PanelSlots, el: HTMLElement | null): void;
}
export interface PanelSlots {
  /** Next to the section's title. */
  title: HTMLElement | null;
  body: HTMLElement | null;
}
const NO_SLOTS: PanelSlots = { title: null, body: null };
/** Its panel holds the chats, with the filters as buttons over them, instead of a list of options. */
export const CHATS_SECTION = '/inbox';

const Ctx = createContext<NavViews>({ picks: {}, pick: () => {}, extra: {}, setExtra: () => {}, panelFixed: false, slots: NO_SLOTS, setSlot: () => {} });

export function NavViewsProvider({ panelFixed, children }: { panelFixed: boolean; children: React.ReactNode }) {
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [extra, setExtraState] = useState<Record<string, NavOption[]>>({});
  const [slots, setSlots] = useState(NO_SLOTS);
  const setSlot = useCallback((name: keyof PanelSlots, el: HTMLElement | null) => setSlots((s) => ({ ...s, [name]: el })), []);
  const pick = useCallback(
    (section: string, value: string) =>
      setPicks((p) => ({ ...p, [section]: { value, n: (p[section]?.n ?? 0) + 1 } })),
    [],
  );
  const setExtra = useCallback(
    (section: string, options: NavOption[]) => setExtraState((e) => ({ ...e, [section]: options })),
    [],
  );
  const value = useMemo(
    () => ({ picks, pick, extra, setExtra, panelFixed, slots, setSlot }),
    [picks, pick, extra, setExtra, panelFixed, slots, setSlot],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useNavViews = () => useContext(Ctx);
export const usePanelFixed = () => useContext(Ctx).panelFixed;
export const viewOf = (picks: Record<string, Pick>, section: string) =>
  picks[section]?.value ?? DEFAULT_VIEW[section] ?? null;

/** The page's side of its options: like useState, plus how many times one was picked. */
export function useSectionView<T extends string>(section: string): [T, (value: T) => void, number] {
  const { picks, pick } = useContext(Ctx);
  const set = useCallback((value: T) => pick(section, value), [pick, section]);
  return [(viewOf(picks, section) ?? '') as T, set, picks[section]?.n ?? 0];
}

/** For options only the page knows. Memoize them. */
export function useSectionOptions(section: string, options: NavOption[]) {
  const { setExtra } = useContext(Ctx);
  useEffect(() => setExtra(section, options), [setExtra, section, options]);
}
