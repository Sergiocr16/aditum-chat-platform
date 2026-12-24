'use client';

// /configuracion — specs 1k (Widget), 1p (SLA), 1o (Sitios conectados), 1j+1m (Equipo).
// Solo visible para rol Admin.

import type { Idioma } from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { PageHero } from '@/components/PageHero';
import { useT } from '@/lib/i18n';
import { navOptions, usePanelFixed, useSectionView } from '@/lib/nav';
import { WidgetConfigTab } from '@/components/config/WidgetConfigTab';
import { SlaConfigTab } from '@/components/config/SlaConfigTab';
import { SitiosTab } from '@/components/config/SitiosTab';
import { EquipoTab } from '@/components/config/EquipoTab';
import { EtiquetasTab } from '@/components/config/EtiquetasTab';
import { AnalizadorTab } from '@/components/config/AnalizadorTab';

type Tab = 'widget' | 'sla' | 'sitios' | 'etiquetas' | 'equipo' | 'analizador';

const M = {
  es: {
    titulo: 'Configuración',
    subtitulo: 'Solo visible para rol Admin',
    soloAdmin: 'Solo administradores',
    soloAdminSub: 'Esta sección es exclusiva del rol Admin. Pedile acceso a un administrador.',
  },
  en: {
    titulo: 'Settings',
    subtitulo: 'Only visible to the Admin role',
    soloAdmin: 'Admins only',
    soloAdminSub: 'This section is exclusive to the Admin role. Ask an administrator for access.',
  },
} as const;

export default function ConfiguracionPage() {
  const { agent, loading } = useAuth();
  const idioma: Idioma = agent?.idioma ?? 'es';
  const m = M[idioma];
  const t = useT();
  const [tab, setTab] = useSectionView<Tab>('/configuracion');
  // Con el panel del menú fijo, las pestañas se eligen ahí.
  const panelFijo = usePanelFixed();

  if (loading || !agent) {
    return <div className="h-full flex items-center justify-center text-chat-name">…</div>;
  }

  // Guard: solo Admin.
  if (agent.perfil?.rol !== 'admin') {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-sm">
          <span className="msr text-[44px] text-warm-gray-3 block mb-3">shield_person</span>
          <div className="text-[15px] font-bold text-chat-name">{m.soloAdmin}</div>
          <p className="text-[12.5px] text-chat-name mt-1.5">{m.soloAdminSub}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Header con tabs horizontales */}
      <div className="flex-none px-4 pt-2.5">
        <PageHero icon="settings" title={m.titulo} detail={m.subtitulo} />
        <nav className={`${panelFijo ? 'hidden' : 'flex mt-3'} gap-1.5 overflow-x-auto pb-1`}>
          {navOptions(t, idioma)['/configuracion'].map(({ value: k, label }) => (
            <button
              key={k}
              onClick={() => setTab(k as Tab)}
              className={`rounded-full px-3.5 py-2 text-[13px] font-medium transition-colors whitespace-nowrap flex-none ${
                tab === k
                  ? 'bg-navy text-white'
                  : 'bg-white text-chat-name hover:bg-cream-2'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </div>

      {/* Contenido de la tab activa */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'widget' && <WidgetConfigTab />}
        {tab === 'sla' && <SlaConfigTab />}
        {tab === 'sitios' && <SitiosTab />}
        {tab === 'etiquetas' && <EtiquetasTab />}
        {tab === 'equipo' && <EquipoTab />}
        {tab === 'analizador' && <AnalizadorTab />}
      </div>
    </div>
  );
}
