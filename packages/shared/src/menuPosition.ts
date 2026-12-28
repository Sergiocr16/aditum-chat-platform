/** The edges of a box, as getBoundingClientRect gives them. */
export interface Edges {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** Space left between the menu and the edges of what it floats over. */
const MARGIN = 8;
/** The row of reactions and the gap under it: it goes above the arrow, and the actions next to it. */
const REACTIONS = 45;

/**
 * Where a message's menu goes, like WhatsApp's: next to the arrow that opens it, over the chat and
 * without scrolling it. When it wouldn't fit above the message box it goes on top of the arrow, and if
 * neither fits, as low as `frame` lets it. Used by the console's and the widget's MessageMenu.
 */
export function placeMessageMenu(p: {
  bubble: Edges;
  /** The bubble's arrow. Touch screens don't have one: there it hangs from the bubble's own side. */
  arrow: Edges | null;
  menu: { width: number; height: number };
  /** The visible part of the thread, down to the message box. */
  thread: Edges;
  /** What the menu can't leave: the window or the widget's chat. */
  frame: { top: number; bottom: number };
  /** One's own messages, on the right: the menu opens towards the left. */
  own: boolean;
}): { left: number; top: number } {
  const { bubble, arrow, menu, thread, frame, own } = p;
  const minTop = frame.top + MARGIN;
  // A long message can start above the visible part.
  const below = Math.max(arrow ? arrow.top + 8 - REACTIONS : bubble.top + 24, thread.top + MARGIN);
  const above = (arrow ? arrow.top : bubble.top - 4) - menu.height;
  let top = below;
  if (below + menu.height > thread.bottom) {
    top = above >= minTop ? above : Math.max(minTop, Math.min(below, frame.bottom - MARGIN - menu.height));
  }
  let left = own ? (arrow ?? bubble).right - menu.width : bubble.left;
  if (!own && arrow) left = arrow.left + 6;
  return {
    top,
    left: Math.max(thread.left + MARGIN, Math.min(left, thread.right - MARGIN - menu.width)),
  };
}
