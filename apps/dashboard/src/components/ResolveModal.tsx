'use client';

import { useState } from 'react';
import type { GlobalSettings, Idioma } from '@aditum-chat/shared';
import {
  CONVERSATION_CATEGORIES,
  categoryLabel,
  conversationCategoryLabels,
} from '@aditum-chat/shared';
import { useAuth } from '@/lib/auth';
import { resolveConversation, useDoc } from '@/lib/data';

const M = {
  es: {
    titulo: '¿Marcar esta conversación como resuelta?',
    subtitulo: 'Asignale una categoría para clasificarla en el historial.',
    categoria: 'Categoría',
    otroPlaceholder: 'Escribí la categoría…',
    aviso:
      'El historial no se pierde: la conversación quedará en las conversaciones anteriores del contacto y el usuario seguirá viendo todos sus mensajes.',
    cancelar: 'Cancelar',
    volver: 'Volver',
    cerrar: 'Cerrar',
    resolver: 'Resolver',
    resolviendo: 'Resolviendo…',
    confirmarTitulo: '¿Cerrar la conversación?',
    confirmarTexto: 'Se marcará como resuelta en la categoría',
    confirmarSi: 'Sí, cerrar',
  },
  en: {
    titulo: 'Mark this conversation as resolved?',
    subtitulo: 'Assign a category to classify it in the history.',
    categoria: 'Category',
    otroPlaceholder: 'Type the category…',
    aviso:
      'Nothing is lost: the conversation will remain in the contact’s past conversations and the user keeps seeing all their messages.',
    cancelar: 'Cancel',
    volver: 'Back',
    cerrar: 'Close',
    resolver: 'Resolve',
    resolviendo: 'Resolving…',
    confirmarTitulo: 'Close the conversation?',
    confirmarTexto: 'It will be marked as resolved in the category',
    confirmarSi: 'Yes, close',
  },
} as const;

/** Íconos del catálogo; las categorías propias de Configuración usan una etiqueta. */
const ICONOS: Record<string, string> = {
  cobros: 'payments',
  reservas: 'event_available',
  mantenimiento: 'build',
  accesos: 'key',
  estados_cuenta: 'receipt_long',
  facturacion: 'request_quote',
  consulta_general: 'help',
  otro: 'edit',
};
const iconoDe = (c: string | null) => ICONOS[c ?? ''] ?? 'label';

export function ResolveModal({
  convId,
  onClose,
  onResolved,
}: {
  convId: string;
  onClose(): void;
  onResolved?(): void;
}) {
  const { agent } = useAuth();
  const idioma: Idioma = agent?.idioma ?? 'es';
  const m = M[idioma];
  const global = useDoc<GlobalSettings & { categorias?: string[] }>('settings/global');
  const categorias: string[] =
    global?.data.categorias && global.data.categorias.length > 0
      ? global.data.categorias
      : [...CONVERSATION_CATEGORIES];

  const [sel, setSel] = useState<string | null>(null);
  const [otro, setOtro] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);

  const categoriaFinal = sel === 'otro' ? otro.trim() : sel;
  const labelMostrar =
    sel === 'otro' ? otro.trim() : categoryLabel(categoriaFinal ?? undefined, idioma);

  async function confirmar() {
    if (!agent || !categoriaFinal) return;
    setBusy(true);
    setError(null);
    try {
      const label =
        sel === 'otro' ? otro.trim() : categoryLabel(categoriaFinal ?? undefined, idioma);
      await resolveConversation(
        convId,
        categoriaFinal,
        label,
        agent.uid,
        agent.perfil?.nombre ?? '',
      );
      onResolved?.();
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const cerrar = () => {
    if (!busy) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-navy-deep/50 flex items-end justify-center sm:items-center sm:p-6"
      onClick={cerrar}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="resolver-titulo"
        className="relative flex max-h-[92dvh] w-full max-w-[440px] flex-col overflow-y-auto rounded-t-[28px] bg-white px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-7 text-chat-name shadow-modal sm:rounded-[28px] sm:px-6 sm:pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={cerrar}
          aria-label={m.cerrar}
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full hover:bg-cream-1"
        >
          <span className="msr text-[20px]">close</span>
        </button>

        <div className="mx-auto flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-ok/10 text-ok">
          <span className="msr text-[30px]">check_circle</span>
        </div>
        <h3
          id="resolver-titulo"
          className="mt-3 text-balance text-center text-[18px] font-semibold leading-6"
        >
          {confirmando ? m.confirmarTitulo : m.titulo}
        </h3>

        {confirmando ? (
          <>
            <p className="mt-1 text-center text-[13.5px]">{m.confirmarTexto}</p>
            <div className="mx-auto mt-4 flex max-w-full items-center gap-2 rounded-full bg-cream-1 px-4 py-2 text-[14px] font-semibold">
              <span className="msr text-[19px] text-navy">{iconoDe(sel)}</span>
              <span className="truncate">{labelMostrar || '—'}</span>
            </div>
          </>
        ) : (
          <>
            <p className="mt-1 text-center text-[13.5px]">{m.subtitulo}</p>
            <div className="mb-2 mt-5 text-[13.5px] font-semibold">{m.categoria}</div>
            <div className="grid grid-cols-2 gap-2">
              {categorias.map((c) => (
                <button
                  key={c}
                  onClick={() => setSel(c)}
                  aria-pressed={sel === c}
                  className={`flex min-h-12 min-w-0 items-center gap-2.5 rounded-2xl px-3 py-2 text-left text-[13.5px] font-medium leading-[17px] transition-colors ${
                    sel === c ? 'bg-navy text-white' : 'bg-cream-1 hover:bg-cream-2'
                  }`}
                >
                  <span
                    className={`msr shrink-0 text-[20px] ${sel === c ? 'text-white' : 'text-navy'}`}
                  >
                    {iconoDe(c)}
                  </span>
                  <span className="min-w-0 break-words">
                    {conversationCategoryLabels[idioma][c] ?? c}
                  </span>
                </button>
              ))}
            </div>
            {sel === 'otro' && (
              <input
                autoFocus
                value={otro}
                onChange={(e) => setOtro(e.target.value)}
                placeholder={m.otroPlaceholder}
                aria-label={m.otroPlaceholder}
                className="mt-2 w-full rounded-2xl border border-warm-border px-4 py-3 text-[16px] outline-none focus:border-navy sm:text-[14px]"
              />
            )}
            <div className="mt-4 flex items-start gap-2 text-[12.5px] leading-[18px]">
              <span className="msr text-[17px] text-navy">history</span>
              <span>{m.aviso}</span>
            </div>
          </>
        )}

        {error && <div className="mt-3 text-center text-[13px] text-danger">{error}</div>}

        <div className="mt-6 grid grid-cols-2 gap-2">
          <button
            onClick={() => (confirmando ? setConfirmando(false) : cerrar())}
            disabled={busy}
            className="h-12 rounded-full bg-cream-1 px-4 text-[14px] font-semibold hover:bg-cream-2 disabled:opacity-50"
          >
            {confirmando ? m.volver : m.cancelar}
          </button>
          <button
            onClick={() => (confirmando ? confirmar() : categoriaFinal && setConfirmando(true))}
            disabled={busy || !categoriaFinal}
            className="h-12 rounded-full bg-ok px-4 text-[14px] font-semibold text-white hover:bg-ok-dark disabled:opacity-40"
          >
            {confirmando ? (busy ? m.resolviendo : m.confirmarSi) : m.resolver}
          </button>
        </div>
      </div>
    </div>
  );
}
