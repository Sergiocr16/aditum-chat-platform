import { useRef, useState } from 'preact/hooks';

/** The wide panel's size and its left column, as the user leaves them. Only on desktop. */
interface Size {
  w?: number;
  h?: number;
  col?: number;
  /** The left column is hidden while something is open next to it. */
  hidden?: boolean;
}

const KEY = 'aditum-chat-tamano';
const MIN = { w: 340, h: 420, col: 250, chat: 380 };
/** Below this the two columns don't fit: one screen at a time, like on a phone. */
const TWO_COLUMNS = 640;

function load(): Size {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === 'number' && v > 0 ? v : undefined);
    return { w: num(s.w), h: num(s.h), col: num(s.col), hidden: s.hidden === true };
  } catch {
    return {}; // the host page may block storage
  }
}

function save(size: Size): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(size));
  } catch {
    /* it just isn't remembered */
  }
}

export type PanelDrag = 'x' | 'y' | 'xy' | 'col';

export function usePanelSize(anchoredRight: boolean) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size>(load);
  const [dragging, setDragging] = useState(false);

  function startDrag(e: PointerEvent, what: PanelDrag) {
    const panel = panelRef.current;
    const handle = e.currentTarget as HTMLElement;
    if (!panel || e.button !== 0) return;
    e.preventDefault(); // no text selection
    const box = panel.getBoundingClientRect();
    const col0 = panel.querySelector('.ac-side-widget')?.getBoundingClientRect().width ?? 0;
    // The panel grows away from the corner the bubble is in; the far side keeps a margin.
    const room = anchoredRight ? box.right - 12 : window.innerWidth - box.left - 12;
    // The home on its own only takes the narrow panel's size.
    const maxW = panel.querySelector('.ac-escritorio-solo') ? Math.min(room, TWO_COLUMNS - 1) : room;
    // Same limit as the CSS height: the bubble needs its room whether it's below the panel or above it.
    const maxH = (panel.parentElement?.getBoundingClientRect().bottom ?? box.bottom) - 90;
    const clamp = (v: number, lo: number, hi: number) => Math.round(Math.max(Math.min(lo, hi), Math.min(hi, v)));
    let next = size;
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - e.clientX;
      const dy = ev.clientY - e.clientY;
      next = { ...size };
      if (what === 'col') next.col = clamp(col0 + dx, MIN.col, box.width - MIN.chat);
      if (what === 'x' || what === 'xy') next.w = clamp(box.width + (anchoredRight ? -dx : dx), MIN.w, maxW);
      if (what === 'y' || what === 'xy') next.h = clamp(box.height - dy, MIN.h, maxH);
      setSize(next);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setDragging(false);
      save(next);
    };
    handle.setPointerCapture(e.pointerId);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    setDragging(true);
  }

  /** Double click: back to the default. */
  function reset(what: PanelDrag) {
    setSize((s) => {
      const next = what === 'col' ? { ...s, col: undefined } : { col: s.col, hidden: s.hidden };
      save(next);
      return next;
    });
  }

  function toggleColumn() {
    setSize((s) => {
      const next = { ...s, hidden: !s.hidden };
      save(next);
      return next;
    });
  }

  const style = [
    size.w && `--ac-w:${size.w}px`,
    size.h && `--ac-h:${size.h}px`,
    size.col && `--ac-col:${size.col}px`,
  ]
    .filter(Boolean)
    .join(';');

  const narrow = !!size.w && size.w < TWO_COLUMNS;
  return { panelRef, style, dragging, startDrag, reset, narrow, columnHidden: !!size.hidden, toggleColumn };
}

export function SizeHandle({
  what,
  title,
  size,
}: {
  what: PanelDrag;
  title: string;
  size: ReturnType<typeof usePanelSize>;
}) {
  return (
    <div
      class={`ac-tam ac-tam-${what}`}
      title={title}
      onPointerDown={(e) => size.startDrag(e, what)}
      onDblClick={() => size.reset(what)}
    />
  );
}
