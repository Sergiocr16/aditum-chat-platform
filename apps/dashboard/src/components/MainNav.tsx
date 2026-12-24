'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { DashMsgKey } from '@aditum-chat/shared';
import { useT } from '@/lib/i18n';
import { iniciales } from '@/lib/data';
import type { PushEstado } from '@/lib/messaging';
import { MAIN_SECTIONS, sectionsFor, SETTINGS_SECTION, type NavSection } from '@/lib/nav';

// Same menu as Aditum App (its `aditum-nav`), in the console's plum: a floating rail on desktop,
// a bottom bar with a "More" sheet on phones. The white panel beside the rail is NavPanel. Styles are the `.nav-*` classes in globals.css.

/** What fits in the phone's bar next to "More". The rest goes in the sheet. */
const TABBAR_SIZE = 4;

export interface NavSite {
  id: string;
  nombre: string;
  icono?: string;
}

export interface MainNavProps {
  isAdmin: boolean;
  name: string;
  unread: number;
  sites: NavSite[];
  siteId: string | null;
  onSite(id: string | null): void;
  push: PushEstado;
  onTogglePush(): void;
  onLogout(): void;
}

const PUSH_LABEL: Record<string, DashMsgKey> = {
  activado: 'nav.push.activado',
  denegado: 'nav.push.denegado',
  'no-disponible': 'nav.push.noDisponible',
};

function Badge({ n }: { n: number }) {
  return n > 0 ? <span className="nav-badge">{n > 99 ? '99+' : n}</span> : null;
}

export function SiteOptions({ sites, siteId, onSite, onDone }: Pick<MainNavProps, 'sites' | 'siteId' | 'onSite'> & { onDone(): void }) {
  const t = useT();
  const options = [{ id: null as string | null, nombre: t('nav.todosLosSitios'), icono: 'domain' }, ...sites];
  return (
    <>
      {options.map((s) => (
        <button
          key={s.id ?? '_'}
          type="button"
          aria-pressed={s.id === siteId}
          className={`nav-opt ${s.id === siteId ? 'nav-opt-on' : ''}`}
          onClick={() => {
            onSite(s.id);
            onDone();
          }}
        >
          <span className="msr text-[20px]">{s.icono || 'apartment'}</span>
          <span className="min-w-0 flex-1 truncate">{s.nombre}</span>
          {s.id === siteId && <span className="msr text-[18px]">check</span>}
        </button>
      ))}
    </>
  );
}

function AccountOptions({ push, onTogglePush, onLogout }: Pick<MainNavProps, 'push' | 'onTogglePush' | 'onLogout'>) {
  const t = useT();
  return (
    <>
      <button type="button" className="nav-opt" onClick={onTogglePush} disabled={push === 'no-disponible'}>
        <span className={`msr text-[20px] ${push === 'activado' ? 'text-ok' : ''}`}>
          {push === 'activado' ? 'notifications_active' : 'notifications_off'}
        </span>
        <span className="min-w-0 flex-1">{t(PUSH_LABEL[push] ?? 'nav.push.activar')}</span>
      </button>
      <button type="button" className="nav-opt" onClick={onLogout}>
        <span className="msr text-[20px]">logout</span>
        <span className="min-w-0 flex-1">{t('nav.salir')}</span>
      </button>
    </>
  );
}

function AccountHeader({ name, isAdmin }: Pick<MainNavProps, 'name' | 'isAdmin'>) {
  const t = useT();
  return (
    <div className="flex items-center gap-3 px-5 pb-2 pt-3.5">
      <span className="nav-avatar">{iniciales(name)}</span>
      <span className="min-w-0">
        <span className="block truncate text-[15px] font-bold leading-tight">{name}</span>
        <span className="flex items-center gap-1 text-[12px] text-warm-gray">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-ok" />
          {t(isAdmin ? 'nav.rol.admin' : 'nav.rol.agente')} · {t('nav.enLinea')}
        </span>
      </span>
    </div>
  );
}

/** Closes on Escape and on navigation, which both the bubbles and the sheet need. */
function useDismiss(open: boolean, close: () => void) {
  const pathname = usePathname();
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => closeRef.current(), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
}

/** Desktop: the floating rail. Hidden below md, where MobileNav takes over. */
export function NavRail(props: MainNavProps & { panelFixed: boolean; panelOpen: boolean; onExpand(): void }) {
  const { isAdmin, name, unread, siteId } = props;
  const t = useT();
  const pathname = usePathname();
  const [bubble, setBubble] = useState<{ kind: 'site' | 'account'; bottom: number } | null>(null);
  const close = () => setBubble(null);
  useDismiss(!!bubble, close);

  const toggle = (kind: 'site' | 'account') => (e: React.MouseEvent<HTMLButtonElement>) => {
    const { bottom } = e.currentTarget.getBoundingClientRect();
    setBubble(bubble?.kind === kind ? null : { kind, bottom: Math.max(10, window.innerHeight - bottom) });
  };

  const link = (n: NavSection) => {
    const active = pathname.startsWith(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        title={t(n.label)}
        aria-current={active ? 'page' : undefined}
        className={`nav-btn ${active ? 'nav-on' : ''}`}
      >
        <span className={`nav-tile msr ${active ? 'msr-fill' : ''}`}>{n.icon}</span>
        <span className="nav-label">{t(n.short ?? n.label)}</span>
        {n.href === '/inbox' && <Badge n={unread} />}
        {n.ai && <span className="nav-ai msr msr-fill" title="Claude">auto_awesome</span>}
      </Link>
    );
  };

  return (
    <>
      <aside className={`nav-rail hidden md:flex ${props.panelOpen && !props.panelFixed ? 'nav-rail-over' : ''}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/aditum-chat-icon.png" alt="Aditum Chat" className="h-9 w-9 flex-none rounded-[11px]" />
        {!props.panelFixed && (
          <button
            type="button"
            className="nav-expand msr"
            title={t('nav.expandir')}
            aria-label={t('nav.expandir')}
            aria-expanded={props.panelOpen}
            onClick={props.onExpand}
          >
            keyboard_double_arrow_right
          </button>
        )}
        <span className="nav-sep" />
        <nav className="nav-list" aria-label={t('nav.menu')}>
          {MAIN_SECTIONS.filter((n) => !n.admin || isAdmin).map(link)}
        </nav>
        <div className="nav-tools">
          <span className="nav-sep" />
          {/* With the panel in place, the site is its top card. */}
          {!props.panelFixed && (
            <button
              type="button"
              className="nav-btn"
              title={siteId ? props.sites.find((s) => s.id === siteId)?.nombre : t('nav.todosLosSitios')}
              aria-haspopup="true"
              aria-expanded={bubble?.kind === 'site'}
              onClick={toggle('site')}
            >
              <span className="nav-tile msr">apartment</span>
              <span className="nav-label">{t('nav.sitios')}</span>
              {siteId && <span className="nav-dot" />}
            </button>
          )}
          {isAdmin && link(SETTINGS_SECTION)}
          <button
            type="button"
            className="nav-account"
            title={name}
            aria-label={t('nav.cuenta')}
            aria-haspopup="true"
            aria-expanded={bubble?.kind === 'account'}
            onClick={toggle('account')}
          >
            <span className="nav-avatar">{iniciales(name)}</span>
          </button>
        </div>
      </aside>

      {bubble && (
        <div className="hidden md:block">
          <div className="fixed inset-0 z-40" onClick={close} aria-hidden />
          <div className="nav-bubble" style={{ bottom: bubble.bottom }}>
            {bubble.kind === 'site' ? (
              <>
                <h3 className="px-5 pb-1.5 pt-3.5 text-[17px] font-bold">{t('nav.sitios')}</h3>
                <div className="overflow-y-auto pb-2.5">
                  <SiteOptions {...props} onDone={close} />
                </div>
              </>
            ) : (
              <>
                <AccountHeader name={name} isAdmin={isAdmin} />
                <div className="pb-2.5">
                  <AccountOptions {...props} />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/** Phones: the bottom bar. It takes its own space instead of floating over the page, so it never covers a button. */
export function MobileNav({ hidden, ...props }: MainNavProps & { hidden: boolean }) {
  const { isAdmin, name, unread, siteId } = props;
  const t = useT();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useDismiss(open, close);

  const all = sectionsFor(isAdmin);
  const tabs = all.slice(0, TABBAR_SIZE);
  const rest = all.slice(TABBAR_SIZE);
  const inRest = rest.some((n) => pathname.startsWith(n.href));

  return (
    <div className={hidden ? 'hidden' : 'md:hidden'}>
      <nav className="nav-tabbar" aria-label={t('nav.menu')}>
        {tabs.map((n) => {
          const active = !open && pathname.startsWith(n.href);
          return (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active ? 'page' : undefined}
              className={`nav-tb ${active ? 'nav-on' : ''}`}
            >
              <span className={`nav-tile msr ${active ? 'msr-fill' : ''}`}>{n.icon}</span>
              <span className="nav-label">{t(n.short ?? n.label)}</span>
              {n.href === '/inbox' && <Badge n={unread} />}
            </Link>
          );
        })}
        <button
          type="button"
          className={`nav-tb ${open || inRest ? 'nav-on' : ''}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <span className="nav-tile msr">more_horiz</span>
          <span className="nav-label">{t('nav.mas')}</span>
          {siteId && <span className="nav-dot" />}
        </button>
      </nav>

      {open && (
        <>
          <div className="nav-scrim" onClick={close} aria-hidden />
          <div className="nav-sheet" role="dialog" aria-modal="true" aria-label={t('nav.mas')}>
            <span className="nav-grab" />
            <div className="flex items-center pr-3.5">
              <div className="min-w-0 flex-1">
                <AccountHeader name={name} isAdmin={isAdmin} />
              </div>
              <button type="button" className="nav-close" onClick={close} aria-label={t('nav.cerrar')}>
                <span className="msr text-[20px]">close</span>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-4 pt-1">
              {rest.length > 0 && (
                <div className="grid grid-cols-3 gap-2 px-3.5 pb-2">
                  {rest.map((n) => (
                    <Link
                      key={n.href}
                      href={n.href}
                      onClick={close}
                      className={`nav-card ${pathname.startsWith(n.href) ? 'nav-card-on' : ''}`}
                    >
                      <span className="nav-card-icon msr">{n.icon}</span>
                      {t(n.label)}
                    </Link>
                  ))}
                </div>
              )}
              <h3 className="px-5 pb-1 pt-2 text-[12.5px] font-semibold text-warm-gray">{t('nav.sitios')}</h3>
              <SiteOptions {...props} onDone={close} />
              <div className="mx-5 my-2 h-px bg-ink/10" />
              <AccountOptions {...props} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
