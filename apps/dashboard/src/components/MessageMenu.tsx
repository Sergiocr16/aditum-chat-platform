'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Idioma } from '@aditum-chat/shared';
import { EMOJI_REACTIONS, placeMessageMenu } from '@aditum-chat/shared';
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
 * It floats over the whole page, so opening it never moves the chat; a click outside or Escape closes it.
 * The widget's twin is apps/widget/src/ui/MessageMenu.tsx: keep them alike.
 */
export function MessageMenu({
  idioma,
  t,
  propio,
  acciones,
  ancla,
  onReaccion,
  onClose,
}: {
  idioma: Idioma;
  t(
    key: 'msg.reaccionar' | 'msg.masEmojis' | 'emoji.buscar' | 'emoji.recientes' | 'emoji.vacio',
  ): string;
  /** On one's own messages it opens towards the left. */
  propio: boolean;
  /** Reply and copy first: "React" goes after the first two, as in WhatsApp. */
  acciones: MessageAction[];
  /** The message's bubble, which the menu opens next to. */
  ancla(): HTMLElement | null;
  onReaccion(emoji: string): void;
  onClose(): void;
}) {
  const [eligiendo, setEligiendo] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const reaccionar = (emoji: string) => {
    onClose();
    onReaccion(emoji);
  };

  // Before painting, so it never shows somewhere else first. The picker is taller: measured again.
  useLayoutEffect(() => {
    const colocar = () => {
      const menu = menuRef.current;
      const burbuja = ancla();
      if (!menu || !burbuja) return;
      const hilo = burbuja.closest('.chat-thread')?.getBoundingClientRect();
      // Hidden on touch screens, where it has no size.
      const flecha = burbuja.querySelector('[data-flecha]')?.getBoundingClientRect();
      const vv = window.visualViewport;
      const arriba = vv?.offsetTop ?? 0;
      const abajo = arriba + (vv?.height ?? window.innerHeight);
      const { left, top } = placeMessageMenu({
        bubble: burbuja.getBoundingClientRect(),
        arrow: flecha?.width ? flecha : null,
        menu: { width: menu.offsetWidth, height: menu.offsetHeight },
        // The thread goes on 30px behind the message box.
        thread: {
          top: hilo?.top ?? arriba,
          bottom: Math.min(hilo ? hilo.bottom - 30 : abajo, abajo),
          left: hilo?.left ?? 0,
          right: hilo?.right ?? window.innerWidth,
        },
        frame: { top: arriba, bottom: abajo },
        own: propio,
      });
      menu.style.left = `${left}px`;
      menu.style.top = `${top}px`;
    };
    colocar();
    // A phone's keyboard, when searching an emoji, only resizes the visual viewport.
    window.addEventListener('resize', colocar);
    window.visualViewport?.addEventListener('resize', colocar);
    return () => {
      window.removeEventListener('resize', colocar);
      window.visualViewport?.removeEventListener('resize', colocar);
    };
    // `ancla` is a new function on every render, for the same bubble.
  }, [eligiendo]);

  const cerrar = useRef(onClose);
  cerrar.current = onClose;
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
    };
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, []);

  const items: MessageAction[] = [
    ...acciones.slice(0, 2),
    { icono: 'mood', texto: t('msg.reaccionar'), onClick: () => setEligiendo(true) },
    ...acciones.slice(2),
  ];

  // The page's events still reach the bubble through React, even from the portal.
  return createPortal(
    <div
      className="mm-fondo font-chat"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
      onDoubleClick={(e) => e.stopPropagation()}
      // Scrolling the emojis isn't swiping the bubble to quote it.
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div ref={menuRef} className="mm" onClick={(e) => e.stopPropagation()}>
        {eligiendo ? (
          <div key="emojis">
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
          <div key="menu" className="mm-cuerpo">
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
    </div>,
    document.body,
  );
}
