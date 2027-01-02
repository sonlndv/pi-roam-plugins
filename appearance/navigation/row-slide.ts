// A row in the hand: the row itself follows the finger or the mouse, and the others slide apart where it will land.
// On a phone a finger that rests on a row picks it up. The phone's own drag would carry the row's link instead: a box
// with the whole address, wider than the sidebar. Beside a chat, on a tablet or a computer, the browser's drag still
// takes a mention into the message, so there link-drag.ts hides only its picture.
const DRAWER = '[data-coding-drawer-kept]';
/** Shorter than the phone's own long press, which comes at half a second. */
export const HOLD = 320;
/** How far a finger may shake while it rests. Further, it scrolls. */
export const SHAKE = 8;
/** How a carried row takes the finger's moves. Set at the first touch, as a phone ignores a listener that comes later. */
export const blocking = { capture: true, passive: false } as const;
/** How long a dropped row waits for the list to take it before it goes back. */
const PATIENCE = 1000;
const LANDING = 220;

/** In the phone's sidebar a finger always rests first, whatever part of a row or heading it is on. Else it scrolls. */
export const rests = (rail: HTMLElement, event: PointerEvent) => event.pointerType === 'touch' && !!rail.closest(DRAWER);
export const LINK = 'a[data-coding-row]';

type Span = { readonly top: number; readonly height: number };
/** How many of the other parts stand before a carried one whose top is at `top`: each whose middle it has not passed. */
export function slotAt(others: readonly Span[], own: Span, top: number): number {
  return others.filter((part) => top > part.top - (part.top > own.top ? own.height : 0) + part.height / 2).length;
}

/** One place in the list. Most hold one row; a section holds its heading and its rows. */
export type Part = readonly HTMLElement[];
export type Slide = {
  /** The finger is at `y`, or the list scrolled under it. */
  follow: (y: number) => void;
  /** How many of `parts` stand before the carried one now, and how many did at first. */
  slot: (parts: readonly Part[]) => { now: number; first: number };
  /** Whether the middle of the carried row is over `element`. */
  over: (element: HTMLElement) => boolean;
  /** Makes room before the part at `slot`. Without one everything stands where it was. */
  open: (parts?: readonly Part[], slot?: number) => void;
  /** Lets go. With a change, all glides from where it is seen to where the change puts it. */
  end: (change?: () => void) => void;
};

let landing: (() => void) | undefined;

/** `grab`: how far below the top of the row it is held. A row that comes back to the list is under the mouse at once. */
export function slide(block: Part, y: number, grab = y - block[0].getBoundingClientRect().top): Slide {
  landing?.();
  const first = block[0], last = block[block.length - 1], list = first.parentElement!;
  const shown = () => [...list.children].filter((node): node is HTMLElement => node instanceof HTMLElement && node.offsetHeight > 0);
  // offsetTop knows nothing of the sliding, so the places stay what they are without it.
  const origin = () => list.getBoundingClientRect().top - (first.offsetParent === list ? -list.clientTop : list.offsetTop);
  const height = (part: Part) => part[part.length - 1].offsetTop + part[part.length - 1].offsetHeight - part[0].offsetTop;
  const span = (part: Part): Span => ({ top: part[0].offsetTop, height: height(part) });
  const room = height(block) + (parseFloat(getComputedStyle(first).marginTop) || 0) + (parseFloat(getComputedStyle(last).marginBottom) || 0);
  const put = (node: HTMLElement, by: number) => { node.style.translate = by ? `0 ${by}px` : ''; };
  let top = first.offsetTop;
  for (const node of block) node.setAttribute('data-son-lifted', '');
  list.setAttribute('data-son-sliding', 'live');
  return {
    follow(at) {
      top = at - grab - origin();
      for (const node of block) put(node, top - first.offsetTop);
    },
    slot(parts) {
      const spans = parts.map(span);
      return { now: slotAt(spans, { top: first.offsetTop, height: room }, top), first: spans.filter((part) => part.top < first.offsetTop).length };
    },
    over(element) {
      const middle = top + height(block) / 2;
      return middle >= element.offsetTop && middle <= element.offsetTop + element.offsetHeight;
    },
    open(parts = [], slot) {
      const nodes = shown();
      const from = nodes.indexOf(first), to = nodes.indexOf(last);
      const before = slot === undefined ? from : slot > 0 ? nodes.indexOf(parts[slot - 1][parts[slot - 1].length - 1]) + 1 : nodes.indexOf(parts[0][0]);
      nodes.forEach((node, i) => {
        if (i < from || i > to) put(node, i > to && i < before ? -room : i < from && i >= before ? room : 0);
      });
    },
    end(change) {
      let timer = 0;
      const changed = new MutationObserver((records) => {
        if (records.some(({ type, target }) => type === 'attributes' || target === list)) land();
      });
      const rest = () => {
        clearTimeout(timer);
        changed.disconnect();
        landing = undefined;
        for (const node of list.children) if (node instanceof HTMLElement) put(node, 0);
        for (const node of block) node.removeAttribute('data-son-lifted');
        list.removeAttribute('data-son-sliding');
      };
      const land = () => {
        clearTimeout(timer);
        changed.disconnect();
        if (!list.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return rest();
        list.setAttribute('data-son-sliding', 'still');
        const now = origin();
        for (const node of shown()) put(node, seen.has(node) ? seen.get(node)! - now - node.offsetTop : 0);
        list.getBoundingClientRect();
        list.setAttribute('data-son-sliding', 'land');
        for (const node of shown()) put(node, 0);
        timer = window.setTimeout(rest, LANDING);
      };
      const seen = new Map(shown().map((node) => [node, node.getBoundingClientRect().top]));
      landing = rest;
      if (!change) return land();
      changed.observe(list, { childList: true, subtree: true, attributeFilter: ['data-chat-zone', 'data-chat-hidden', 'data-chat-empty'] });
      timer = window.setTimeout(land, PATIENCE);
      change();
    },
  };
}
