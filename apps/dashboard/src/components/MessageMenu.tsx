'use client';

import { useRef, useState } from 'react';
import type { Idioma } from '@aditum-chat/shared';
import { EMOJI_REACTIONS } from '@aditum-chat/shared';
import { EmojiPicker } from './EmojiPicker';

export interface MessageAction {
  icono: string;
  texto: string;
  onClick(): void;
  /** Drawn after a line, apart from the rest. */
  aparte?: boolean;
}

/**
 * A message's menu, like WhatsApp's: a pill with the quick reactions and, below it, the actions.
 * "+" and "React" swap them for the emoji picker, to react with any other one.
 * The widget's twin is apps/widget/src/ui/MessageMenu.tsx: keep them alike.
 */
export function MessageMenu({
  idioma,
  t,
  propio,
  acciones,
  alMostrar,
  onReaccion,
  onClose,
}: {
  idioma: Idioma;
  t(
    key: 'msg.reaccionar' | 'msg.masEmojis' | 'emoji.buscar' | 'emoji.recientes' | 'emoji.vacio',
  ): string;
  /** On one's own messages it hangs from the right edge. */
  propio: boolean;
  /** Reply and copy first: "React" goes after the first two, as in WhatsApp. */
  acciones: MessageAction[];
  /** Called with the menu when it opens and when it grows, to scroll it into view. */
  alMostrar(el: HTMLDivElement | null): void;
  onReaccion(emoji: string): void;
  onClose(): void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const reaccionar = (emoji: string) => {
    onClose();
    onReaccion(emoji);
  };
  const items: MessageAction[] = [
    ...acciones.slice(0, 2),
    { icono: 'mood', texto: t('msg.reaccionar'), onClick: () => setEligiendo(true) },
    ...acciones.slice(2),
  ];

  return (
    <div
      ref={menuRef}
      className={`mm ${propio ? 'mm-propio' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      // Scrolling the emojis isn't swiping the bubble to quote it.
      onTouchStart={(e) => e.stopPropagation()}
    >
      {eligiendo ? (
        <div key="emojis" ref={alMostrar}>
          <EmojiPicker
            idioma={idioma}
            textos={{ buscar: t('emoji.buscar'), recientes: t('emoji.recientes'), vacio: t('emoji.vacio') }}
            ancla={menuRef}
            enMenu
            onPick={reaccionar}
            onClose={onClose}
          />
        </div>
      ) : (
        <div key="menu" ref={alMostrar} className="mm-cuerpo">
          <div className="mm-emojis">
            {EMOJI_REACTIONS.map((e) => (
              <button key={e} type="button" aria-label={e} onClick={() => reaccionar(e)}>
                {e}
              </button>
            ))}
            <button
              type="button"
              aria-label={t('msg.masEmojis')}
              title={t('msg.masEmojis')}
              onClick={() => setEligiendo(true)}
            >
              <span className="msr">add</span>
            </button>
          </div>
          <div className="mm-lista">
            {items.map((a) => (
              <button key={a.icono} type="button" className={a.aparte ? 'mm-aparte' : undefined} onClick={a.onClick}>
                <span className="msr">{a.icono}</span>
                {a.texto}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
