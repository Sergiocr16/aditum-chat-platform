'use client';

import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth';
import { CHATS_SECTION, NavViewsProvider } from '@/lib/nav';
import { type MainNavProps, MobileNav, NavRail } from './MainNav';
import { NavPanel } from './NavPanel';
import { useMediaQuery } from './ResizeHandle';
import { toDate, useConversations, useSites, withoutParkedBots } from '@/lib/data';
import { playNotificationSound } from '@/lib/sound';
import {
  deshabilitarPush,
  habilitarPush,
  pushDisponible,
  pushPreferencia,
  type PushEstado,
} from '@/lib/messaging';

// Sitio seleccionado globalmente ("Todos los sitios" = null) — diseño 1e.
const SiteCtx = createContext<{ siteId: string | null; setSiteId(v: string | null): void }>({
  siteId: null,
  setSiteId: () => {},
});
export const useSiteFilter = () => useContext(SiteCtx);

// Mobile topbar visibility — the inbox hides it while a conversation is open
// to reclaim vertical space (the back arrow keeps navigation reachable).
const TopbarCtx = createContext<{ setOculto(v: boolean): void }>({ setOculto: () => {} });
export const useMobileTopbar = () => useContext(TopbarCtx);

export function Shell({ children }: { children: React.ReactNode }) {
  const { agent, loading, logout } = useAuth();
  const router = useRouter();
  const sites = useSites();
  const [siteId, setSiteId] = useState<string | null>(null);
  const [topbarOculto, setTopbarOculto] = useState(false);

  // Panel blanco del menú: fijo al lado de la página si hay ancho (y no lo contrajeron);
  // si no, flota encima al abrirlo. En el inbox lleva adentro la lista de chats, así que ahí
  // no quita espacio y va fijo en todo escritorio.
  const enInbox = usePathname().startsWith(CHATS_SECTION);
  const esAncha = useMediaQuery('(min-width: 1440px)');
  const esMd = useMediaQuery('(min-width: 768px)');
  const hayAncho = esAncha || (enInbox && esMd);
  const [panelContraido, setPanelContraido] = useState(false);
  const [panelFlotando, setPanelFlotando] = useState(false);
  useEffect(() => {
    setPanelContraido(localStorage.getItem('aditum-menu-contraido') === 'on');
  }, []);
  useEffect(() => {
    if (enInbox) setPanelFlotando(false);
  }, [enInbox]);
  const panelFijo = hayAncho && !panelContraido;
  const panelAbierto = panelFijo || (!hayAncho && panelFlotando);
  function abrirPanel(abrir: boolean) {
    if (!hayAncho) return setPanelFlotando(abrir);
    setPanelContraido(!abrir);
    localStorage.setItem('aditum-menu-contraido', abrir ? 'off' : 'on');
  }

  // Push de escritorio (FCM). En emulador queda 'no-disponible'.
  const [push, setPush] = useState<PushEstado>('desactivado');
  useEffect(() => {
    if (!pushDisponible()) return setPush('no-disponible');
    if (!agent) return;
    const pref = pushPreferencia();
    const permisoDado = 'Notification' in window && Notification.permission === 'granted';
    const tokenRegistrado = (agent.perfil?.fcmTokens?.length ?? 0) > 0;
    // Rehidratar encendido con la preferencia guardada, o — si localStorage se
    // perdió (p. ej. PWA instalada = storage aparte) — con permiso ya dado +
    // token del agente registrado. Un 'off' explícito siempre gana.
    if (permisoDado && pref !== 'off' && (pref === 'on' || tokenRegistrado)) {
      setPush('activado'); // reflejo inmediato; abajo se refresca el token
      habilitarPush(agent.uid).then(setPush);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agent?.uid, agent?.perfil?.fcmTokens?.length]);

  async function togglePush() {
    if (!agent || push === 'no-disponible') return;
    setPush(push === 'activado' ? await deshabilitarPush(agent.uid) : await habilitarPush(agent.uid));
  }

  // Conversaciones del sitio (global): alimenta el aviso sonoro en cualquier
  // página y el chip de no-leídos junto a "Inbox".
  const convsGlobal = useConversations(siteId, 'todas', agent?.uid ?? '_');
  const enEspera = useConversations(siteId, 'esperando', agent?.uid ?? '_');
  const inboxUnread = withoutParkedBots(convsGlobal, enEspera).filter(
    (c) => (c.data.unread?.agentes ?? 0) > 0,
  ).length;
  const vistosRef = useRef<Map<string, number> | null>(null);
  useEffect(() => {
    if (convsGlobal.length === 0) return;
    const actuales = new Map(
      convsGlobal.map((c) => [c.id, toDate(c.data.lastMessage?.at)?.getTime() ?? 0]),
    );
    if (!vistosRef.current) {
      vistosRef.current = actuales; // primer snapshot: no sonar por el historial
      return;
    }
    const huboNuevo = convsGlobal.some((c) => {
      const ts = actuales.get(c.id) ?? 0;
      const visto = vistosRef.current!.get(c.id) ?? 0;
      return ts > visto && c.data.lastMessage?.senderTipo === 'user';
    });
    vistosRef.current = actuales;
    if (huboNuevo && localStorage.getItem('aditum-chat-sonido') !== 'off') {
      playNotificationSound();
    }
  }, [convsGlobal]);

  useEffect(() => {
    if (!loading && !agent) router.replace('/login');
  }, [loading, agent, router]);

  if (loading || !agent) {
    return <div className="min-h-screen flex items-center justify-center text-warm-gray">…</div>;
  }

  const nav: MainNavProps = {
    isAdmin: agent.perfil?.rol === 'admin',
    name: agent.perfil?.nombre ?? agent.user.email ?? '?',
    unread: inboxUnread,
    sites: sites.map((s) => ({ id: s.id, nombre: s.data.nombre, icono: s.data.icono })),
    siteId,
    onSite: setSiteId,
    push,
    onTogglePush: togglePush,
    onLogout: () => void logout().then(() => router.replace('/login')),
  };

  return (
    <SiteCtx.Provider value={{ siteId, setSiteId }}>
      <TopbarCtx.Provider value={{ setOculto: setTopbarOculto }}>
      <NavViewsProvider panelFixed={panelFijo}>
      {/* h-dvh (no h-screen): 100vh se pasa del viewport visible en Safari
          móvil — corta el composer y deja scrollear la ventana entera. */}
      <div className="flex h-dvh overflow-hidden bg-cream-1">
        <NavRail
          {...nav}
          panelFixed={panelFijo}
          panelOpen={panelAbierto}
          onExpand={() => abrirPanel(!panelAbierto)}
        />
        <NavPanel
          {...nav}
          mode={panelFijo ? 'fixed' : panelAbierto ? 'overlay' : 'closed'}
          onCollapse={() => abrirPanel(false)}
        />
        {panelAbierto && !panelFijo && (
          <div className="nav-panel-scrim hidden md:block" onClick={() => abrirPanel(false)} aria-hidden />
        )}

        {/* En escritorio empieza 10px antes, bajo el espacio del menú, para no recortar la sombra de las tarjetas. */}
        <div className="flex-1 min-w-0 flex flex-col overflow-hidden md:-ml-2.5">
          {/* Topbar móvil: solo la marca (oculto en ≥md y con conversación abierta) */}
          <header
            className={`${topbarOculto ? 'hidden' : 'flex'} md:hidden flex-none items-center min-h-12 px-4 pt-[env(safe-area-inset-top)] bg-navy-deep text-white`}
          >
            <span className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/aditum-chat-icon.png" alt="" className="h-6 w-6 rounded-md" />
              <span className="text-[12.5px] font-bold tracking-[0.12em] leading-none">
                ADITUM <span className="text-white/60 font-semibold">CHAT</span>
              </span>
            </span>
          </header>
          <main className="flex-1 min-w-0 overflow-hidden bg-cream-1 md:pl-2.5">{children}</main>
          <MobileNav {...nav} hidden={topbarOculto} />
        </div>
      </div>
      </NavViewsProvider>
      </TopbarCtx.Provider>
    </SiteCtx.Provider>
  );
}
