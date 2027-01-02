// A mouse drags a chat by its link (link-drag.ts) and a section by its heading; the native desktop dots open on
// mousedown. A finger drags the dots of a row, which still open their native menu on a tap. In the phone's sidebar it
// rests first, and may be anywhere on the row (row-slide.ts). However it is taken, the row itself moves.
import { bindLinkDrag } from './link-drag.ts';
import { blocking, HOLD, LINK, rests, SHAKE } from './row-slide.ts';
import { carry, type Carried, type Drop } from './section-slide.ts';

const rowSelector = '[data-chat-drag][data-coding-item]';
const headingSelector = '[data-son-groups] > [data-personal-section]';
function dragRow(el: Element) {
  const row = el.closest<HTMLElement>('[data-coding-item-of]');
  return row?.matches(rowSelector) ? row : undefined;
}
export function bindChatDrag(rail: HTMLElement, move: (drop: Drop) => void) {
  const doc = rail.ownerDocument;
  let from: HTMLElement | undefined;
  let pointer:
    | { id: number; x: number; y: number; grip: HTMLElement; hold?: number; moved?: boolean }
    | undefined;
  let carried: Carried | undefined;
  let edge = 0,
    since = 0,
    frame = 0,
    x = 0,
    y = 0;
  let swallow = false;
  const scroll =
    rail.querySelector<HTMLElement>('[data-coding-rail-scroll]') ??
    rail.closest<HTMLElement>('[data-coding-rail-scroll]');
  function finish(change?: () => void) {
    clearTimeout(pointer?.hold);
    carried?.end(change);
    carried = undefined;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    edge = 0;
    from = undefined;
    const ended = pointer;
    pointer = undefined;
    window.removeEventListener('touchmove', touchMove, blocking);
    if (ended?.grip.hasPointerCapture(ended.id)) ended.grip.releasePointerCapture(ended.id);
  }
  function scrollEdge() {
    frame = 0;
    if (!from || !scroll) return;
    const b = scroll.getBoundingClientRect();
    const step = x < b.left || x > b.right ? 0 : y < b.top + 32 ? -7 : y > b.bottom - 32 ? 7 : 0;
    if (step !== edge) {
      edge = step;
      since = performance.now();
    }
    if (!step) return;
    if (performance.now() - since >= 300) {
      const old = scroll.scrollTop;
      scroll.scrollTop += step;
      if (old === scroll.scrollTop) return;
      carried?.follow(y);
    }
    frame = requestAnimationFrame(scrollEdge);
  }
  function track(px: number, py: number) {
    x = px;
    y = py;
    if (!frame) frame = requestAnimationFrame(scrollEdge);
    carried?.follow(y);
  }
  function commit(py: number) {
    const next = carried?.follow(py);
    finish(next && (() => move(next)));
  }
  const stopLink = bindLinkDrag(rail, {
    pick: (link) => (from = dragRow(link)),
    over(px, py, grab) {
      if (from?.isConnected) carried ??= carry(from, py, grab);
      track(px, py);
    },
    out() {
      carried?.end();
      carried = undefined;
      cancelAnimationFrame(frame);
      frame = edge = 0;
    },
    drop(_, py, grab) {
      if (from?.isConnected) carried ??= carry(from, py, grab);
      commit(py);
    },
    end: () => finish(),
  });
  function down(e: PointerEvent) {
    swallow = false;
    if (pointer || e.button !== 0 || !e.isPrimary || !(e.target instanceof Element)) return;
    const heading = e.target.closest<HTMLElement>('button[data-section-grip]');
    const touch = e.pointerType === 'touch';
    const rest = rests(rail, e);
    const grip =
      heading ?? (touch && e.target.closest<HTMLElement>(rest ? `${LINK}, [data-coding-more]` : '[data-coding-more]'));
    if (!grip || (!heading && !dragRow(grip))) return;
    if (touch) window.addEventListener('touchmove', touchMove, blocking);
    const hold = rest ? window.setTimeout(lift, HOLD) : undefined;
    if (heading && !rest) grip.setPointerCapture(e.pointerId);
    pointer = { grip, id: e.pointerId, x: e.clientX, y: e.clientY, hold };
  }
  const held = (grip: HTMLElement) => grip.closest<HTMLElement>(headingSelector) ?? dragRow(grip);
  /** The finger rested: from here the row follows it, and neither the list nor the sidebar does. */
  function lift() {
    if (!pointer) return;
    from = held(pointer.grip);
    if (!from) return finish();
    pointer.grip.setPointerCapture(pointer.id);
    carried = carry(from, pointer.y);
  }
  function motion(e: PointerEvent) {
    if (!pointer || e.pointerId !== pointer.id) return;
    const far = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y);
    if (!from && pointer.hold !== undefined) {
      if (far > SHAKE) finish();
      return;
    }
    if (far > SHAKE) pointer.moved = true;
    if (!from) {
      if (far < 7) return;
      from = held(pointer.grip);
      if (!from) return;
      pointer.grip.setPointerCapture(e.pointerId);
      carried = carry(from, pointer.y);
    }
    track(e.clientX, e.clientY);
  }
  function up(e: PointerEvent) {
    if (e.pointerId !== pointer?.id) return;
    if (from) {
      // A slow press of a button that moved nothing is still a press. A link would leave the sidebar.
      swallow = pointer.hold === undefined || !!pointer.moved || pointer.grip.matches(LINK);
      commit(e.clientY);
    } else finish();
  }
  function click(e: MouseEvent) {
    if (swallow && e.detail) {
      swallow = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' && from) {
      swallow = !!pointer;
      finish();
    }
  }
  // Starting HTML drag cancels the initiating pointer. Touch capture also
  // transfers from the icon path to its button. Neither ends our drag.
  function cancel(e: PointerEvent) {
    if (pointer?.id === e.pointerId && (e.type === 'pointercancel' || e.target === pointer.grip)) finish();
  }
  // The phone's own menu and drag of a held link, which would end the touch.
  const own = (event: Event) => {
    if (pointer?.hold !== undefined) event.preventDefault();
  };
  const events = {
    contextmenu: own,
    pointerdown: down,
    pointermove: motion,
    pointerup: up,
    pointercancel: cancel,
    lostpointercapture: cancel,
    click,
    dragstart: own,
  };
  // Once a row is carried, neither the list nor the sidebar follows the finger. The sidebar's swipe listens on the
  // document, so this has to hear the finger before it: on the window.
  const touchMove = (event: TouchEvent) => {
    if (!pointer || !from) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  };
  const ended = () => finish();
  rail.setAttribute('data-son-lifts', '');
  for (const [kind, fn] of Object.entries(events)) rail.addEventListener(kind, fn as EventListener, true);
  doc.addEventListener('keydown', key, true);
  window.addEventListener('blur', ended);
  return () => {
    finish();
    stopLink();
    rail.removeAttribute('data-son-lifts');
    for (const [kind, fn] of Object.entries(events))
      rail.removeEventListener(kind, fn as EventListener, true);
    doc.removeEventListener('keydown', key, true);
    window.removeEventListener('blur', ended);
  };
}
