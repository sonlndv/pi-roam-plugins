// Only the project band; the authorized model, not the DOM, supplies membership.
import { type RefObject, useLayoutEffect } from 'react';

const rows = '[data-coding-item-of="place"], [data-coding-item-of="place"] [data-coding-item-of="session"]';
const mask = 'data-out-of-scope';
export function ProjectMask({
  anchor,
  items,
}: {
  anchor: RefObject<HTMLElement | null>;
  items: ReadonlySet<string> | undefined;
}) {
  useLayoutEffect(() => {
    const rail = anchor.current?.closest<HTMLElement>('[data-coding-rail]');
    if (!rail || !items) return;
    const sync = () => {
      for (const item of rail.querySelectorAll<HTMLElement>(rows)) {
        const id = item.dataset.codingItem;
        item.toggleAttribute(mask, !id || !items.has(id));
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(rail, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-coding-item', 'data-coding-item-of'],
    });
    return () => {
      observer.disconnect();
      for (const row of rail.querySelectorAll(`[${mask}]`)) row.removeAttribute(mask);
    };
  }, [anchor, items]);
  return null;
}
