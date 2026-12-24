import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Idioma } from '@aditum-chat/shared';
import { emojiCategories, recentEmojis, rememberEmoji, searchEmojis } from '@aditum-chat/shared';

/**
 * Emoji picker, like WhatsApp's: a bubble over the message box with a tab per category, a search and
 * the recent ones. It stays open while picking; it closes with Escape or a click outside `ancla`.
 * The console's twin is apps/dashboard/src/components/EmojiPicker.tsx: keep them alike.
 */
export function EmojiPicker({
  idioma,
  textos,
  ancla,
  enMenu,
  onPick,
  onClose,
}: {
  idioma: Idioma;
  textos: { buscar: string; recientes: string; vacio: string };
  /** The message box: clicks inside it don't close the picker. */
  ancla: { current: HTMLElement | null };
  /** Inside a message's menu, which scrolls with the chat: it keeps its own height. */
  enMenu?: boolean;
  onPick(emoji: string): void;
  onClose(): void;
}) {
  const [texto, setTexto] = useState('');
  const [activa, setActiva] = useState(0);
  // Read once: the row doesn't move under the pointer while picking.
  const [recientes] = useState(recentEmojis);
  const listaRef = useRef<HTMLDivElement>(null);
  const cajaRef = useRef<HTMLDivElement>(null);
  const cerrar = useRef(onClose);
  cerrar.current = onClose;

  const secciones = useMemo(() => {
    const nombres = new Map(emojiCategories().flatMap((c) => c.emojis.map((e) => [e.emoji, e.nombre[idioma]])));
    const cats = emojiCategories().map((c) => ({
      id: c.id,
      icono: c.icono,
      titulo: c.label[idioma],
      emojis: c.emojis.map((e) => ({ emoji: e.emoji, nombre: e.nombre[idioma] })),
    }));
    if (recientes.length === 0) return cats;
    return [
      {
        id: 'recientes',
        icono: 'schedule',
        titulo: textos.recientes,
        emojis: recientes.map((emoji) => ({ emoji, nombre: nombres.get(emoji) ?? emoji })),
      },
      ...cats,
    ];
  }, [idioma, recientes, textos.recientes]);
  const resultados = useMemo(() => (texto.trim() ? searchEmojis(texto) : null), [texto]);

  useEffect(() => {
    const fuera = (e: PointerEvent) => {
      // composedPath sees inside the widget's shadow root; the event's target doesn't.
      if (ancla.current && !e.composedPath().includes(ancla.current)) cerrar.current();
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cerrar.current();
    };
    document.addEventListener('pointerdown', fuera, true);
    document.addEventListener('keydown', tecla, true);
    return () => {
      document.removeEventListener('pointerdown', fuera, true);
      document.removeEventListener('keydown', tecla, true);
    };
  }, [ancla]);

  // Never taller than the chat above the message box (short windows, a phone's keyboard).
  useLayoutEffect(() => {
    const chat = ancla.current?.parentElement;
    if (!chat || enMenu) return;
    const medir = () => {
      if (!ancla.current || !cajaRef.current) return;
      const libre = ancla.current.getBoundingClientRect().top - chat.getBoundingClientRect().top;
      cajaRef.current.style.maxHeight = `${Math.max(160, libre - 8)}px`;
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(chat);
    ro.observe(ancla.current!);
    return () => ro.disconnect();
  }, [ancla, enMenu]);

  useLayoutEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = 0;
  }, [texto]);

  function onScroll() {
    const lista = listaRef.current;
    if (!lista || resultados) return;
    const tope = lista.getBoundingClientRect().top + 24;
    let i = 0;
    [...lista.children].forEach((s, n) => {
      if (s.getBoundingClientRect().top <= tope) i = n;
    });
    setActiva(i);
  }

  function irA(i: number) {
    setTexto('');
    setActiva(i);
    // After the sections are back, if it was showing search results.
    requestAnimationFrame(() => {
      const lista = listaRef.current;
      const s = lista?.children[i];
      if (lista && s) lista.scrollTop += s.getBoundingClientRect().top - lista.getBoundingClientRect().top;
    });
  }

  const celdas = (emojis: { emoji: string; nombre: string }[]) => (
    <div class="ac-emo-grid">
      {emojis.map((e) => (
        <button
          key={e.emoji}
          type="button"
          title={e.nombre}
          aria-label={e.nombre}
          // Keeps the caret in the message.
          onMouseDown={(ev) => ev.preventDefault()}
          onClick={() => {
            rememberEmoji(e.emoji);
            onPick(e.emoji);
          }}
        >
          {e.emoji}
        </button>
      ))}
    </div>
  );

  return (
    <div class="ac-emo" ref={cajaRef} role="dialog" aria-label="Emoji">
      <div class="ac-emo-tabs">
        {secciones.map((s, i) => (
          <button
            key={s.id}
            type="button"
            title={s.titulo}
            aria-label={s.titulo}
            aria-pressed={!resultados && i === activa}
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => irA(i)}
          >
            <span class="ac-icon">{s.icono}</span>
          </button>
        ))}
      </div>
      <label class="ac-emo-buscar">
        <span class="ac-icon">search</span>
        <input
          type="text"
          value={texto}
          placeholder={textos.buscar}
          aria-label={textos.buscar}
          onInput={(e) => setTexto((e.target as HTMLInputElement).value)}
        />
      </label>
      <div class="ac-emo-lista" ref={listaRef} onScroll={onScroll}>
        {resultados
          ? resultados.length > 0
            ? celdas(resultados.map((e) => ({ emoji: e.emoji, nombre: e.nombre[idioma] })))
            : <div class="ac-emo-vacio">{textos.vacio}</div>
          : secciones.map((s) => (
              <section key={s.id}>
                <h4>{s.titulo}</h4>
                {celdas(s.emojis)}
              </section>
            ))}
      </div>
    </div>
  );
}
