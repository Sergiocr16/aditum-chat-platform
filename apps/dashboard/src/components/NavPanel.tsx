'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { CHATS_SECTION, navOptions, sectionsFor, useNavViews, viewOf, type NavOption, type NavSection } from '@/lib/nav';
import { SiteOptions, type NavSite } from './MainNav';
import { useColumnWidth } from './ResizeHandle';

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/**
 * Aditum App's second menu: the white panel next to the rail, with the site on top, a search over the whole menu
 * and the current section's options. Beside the page when there's room (`fixed`), floating over it when not.
 */
export function NavPanel({
  isAdmin,
  sites,
  siteId,
  onSite,
  mode,
  onCollapse,
}: {
  isAdmin: boolean;
  sites: NavSite[];
  siteId: string | null;
  onSite(id: string | null): void;
  mode: 'fixed' | 'overlay' | 'closed';
  onCollapse(): void;
}) {
  const t = useT();
  const { agent } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { picks, pick, extra, setSlot } = useNavViews();
  const menuWidth = useColumnWidth('aditum-menu-ancho', 272, 220, 420);
  // Chats need more room than options, and keep the width the inbox's list had.
  const chatsWidth = useColumnWidth('aditum-inbox-lista', 340, 260, 560);
  const titleSlot = useCallback((el: HTMLElement | null) => setSlot('title', el), [setSlot]);
  const bodySlot = useCallback((el: HTMLElement | null) => setSlot('body', el), [setSlot]);
  const [resizing, setResizing] = useState(false);
  const [siteOpen, setSiteOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const idioma = agent?.idioma ?? 'es';

  const sections = useMemo(() => sectionsFor(isAdmin), [isAdmin]);
  const options = useMemo(() => ({ ...navOptions(t, idioma), ...extra }), [t, idioma, extra]);
  const current = sections.find((s) => pathname.startsWith(s.href)) ?? sections[0];

  const withChats = current.href === CHATS_SECTION;
  const width = withChats ? chatsWidth : menuWidth;

  const q = norm(query.trim());
  const groups = useMemo(
    () =>
      q
        ? sections
            .map((section) => {
              const own = options[section.href] ?? [];
              const rows = norm(t(section.label)).includes(q) ? own : own.filter((o) => norm(o.label).includes(q));
              return { section, rows };
            })
            .filter((g) => g.rows.length > 0)
        : [],
    [q, sections, options, t],
  );
  const flat = groups.flatMap((g) => g.rows.map((option) => ({ section: g.section, option })));

  const open = (section: NavSection, option: NavOption) => {
    pick(section.href, option.value);
    if (!pathname.startsWith(section.href)) router.push(section.href);
    setQuery('');
    if (mode === 'overlay') onCollapse();
  };

  useEffect(() => {
    if (mode === 'closed') {
      setSiteOpen(false);
      setQuery('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'Escape') setSiteOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // The width animates when it opens, but it has to follow the pointer while it's dragged.
  useEffect(() => {
    if (!resizing) return;
    const stop = () => setResizing(false);
    document.addEventListener('mouseup', stop);
    return () => document.removeEventListener('mouseup', stop);
  }, [resizing]);

  const row = (section: NavSection, option: NavOption, on: boolean, focused = false) => (
    <button
      key={`${section.href}:${option.value}`}
      type="button"
      aria-current={on ? 'true' : undefined}
      className={`nav-opt ${on ? 'nav-opt-on' : ''} ${focused ? 'nav-opt-cursor' : ''}`}
      onClick={() => open(section, option)}
    >
      <span className="msr flex-none text-[20px]">{option.icon}</span>
      <span className="min-w-0 flex-1 truncate">{option.label}</span>
    </button>
  );

  const site = sites.find((s) => s.id === siteId);
  const inner = mode === 'overlay' ? 300 : width.width;

  return (
    <aside
      className={`nav-panel nav-panel-${mode} ${resizing ? 'nav-panel-resizing' : ''} hidden md:block`}
      style={{ '--nav-panel-w': `${inner}px` } as React.CSSProperties}
      aria-label={t('nav.opciones')}
      inert={mode === 'closed'}
    >
      <div className="nav-panel-inner">
        <div className="relative mx-3 mb-1.5 mt-3.5">
          <button type="button" className="nav-site" aria-expanded={siteOpen} onClick={() => setSiteOpen(!siteOpen)}>
            <span className="nav-site-chip msr">{site ? site.icono || 'apartment' : 'domain'}</span>
            <span className="min-w-0 flex-1">
              <small className="block text-[11px] leading-tight text-warm-gray">{t('nav.sitio')}</small>
              <b className="block truncate text-[15px] font-semibold leading-tight">
                {site?.nombre ?? t('nav.todosLosSitios')}
              </b>
            </span>
            <span className="msr text-[18px] text-warm-gray-2">unfold_more</span>
          </button>
          {siteOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setSiteOpen(false)} aria-hidden />
              <div className="nav-site-pop">
                <SiteOptions sites={sites} siteId={siteId} onSite={onSite} onDone={() => setSiteOpen(false)} />
              </div>
            </>
          )}
        </div>

        <label className="nav-search">
          <span className="msr text-[18px] text-warm-gray-2">search</span>
          <input
            ref={searchRef}
            value={query}
            placeholder={t('nav.buscar')}
            aria-label={t('nav.buscar')}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursor(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                if (flat.length) setCursor((cursor + step + flat.length) % flat.length);
              } else if (e.key === 'Enter' && flat[cursor]) {
                open(flat[cursor].section, flat[cursor].option);
              } else if (e.key === 'Escape') {
                setQuery('');
              }
            }}
          />
          {query && (
            <button type="button" className="msr text-[18px] text-warm-gray-2" aria-label={t('nav.limpiar')} onClick={() => setQuery('')}>
              cancel
            </button>
          )}
        </label>

        <div className="flex items-center justify-between gap-2 pb-2 pl-[22px] pr-4 pt-3.5">
          <h2 className="flex-none text-[22px] font-bold tracking-[-0.01em]">
            {q ? t('nav.resultados') : t(current.label)}
          </h2>
          {withChats && <div ref={titleSlot} className={`min-w-0 flex-1 items-center gap-2 ${q ? 'hidden' : 'flex'}`} />}
          <button type="button" className="nav-collapse msr" title={t('nav.contraer')} aria-label={t('nav.contraer')} onClick={onCollapse}>
            keyboard_double_arrow_left
          </button>
        </div>

        {/* Stays mounted during a search, so the list keeps its scroll. */}
        {withChats && <div ref={bodySlot} className={`min-h-0 flex-1 flex-col ${q ? 'hidden' : 'flex'}`} />}
        <div key={q ? 'search' : current.href} className="nav-panel-list" hidden={withChats && !q}>
          {!q
            ? (options[current.href] ?? []).map((o) => row(current, o, viewOf(picks, current.href) === o.value))
            : groups.map((g) => (
                <div key={g.section.href}>
                  <p className="px-[22px] pb-1 pt-3 text-[11.5px] font-bold uppercase tracking-[0.12em] text-warm-gray">
                    {t(g.section.label)}
                  </p>
                  {g.rows.map((o) => row(g.section, o, false, flat[cursor]?.section === g.section && flat[cursor]?.option === o))}
                </div>
              ))}
          {q && flat.length === 0 && (
            <p className="px-[22px] py-7 text-center text-[14px] text-warm-gray">{t('nav.sinResultados')}</p>
          )}
        </div>
      </div>
      {mode === 'fixed' && (
        <div
          className="nav-resizer"
          role="separator"
          aria-orientation="vertical"
          title={t('nav.ancho')}
          onMouseDown={(e) => {
            setResizing(true);
            width.startDrag(e, 1);
          }}
          onDoubleClick={width.reset}
        />
      )}
    </aside>
  );
}
