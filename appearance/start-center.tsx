import type { ComposerButtonProps } from '@earendil-works/pi-roam/v1/web/transcript';
import { useLayoutEffect, useRef } from 'react';

export function StartCenter({ where }: ComposerButtonProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const drop = anchor.current?.closest<HTMLElement>('[data-attach-drop]');
    const pane = drop?.closest<HTMLElement>('[data-coding-start] > div');
    const field = drop?.querySelector<HTMLElement>('[data-composer-field]');
    if (!pane || !field || !drop) return;

    // Placed by what is above the field, so a row that loads below it moves nothing, and by the field at its
    // shortest, so further lines grow down and leave the heading where it is while there is room.
    let width = 0;
    let shortest = Infinity;
    const balance = () => {
      const box = drop.getBoundingClientRect();
      const input = field.getBoundingClientRect();
      if (input.width !== width) shortest = Infinity;
      width = input.width;
      shortest = Math.min(shortest, input.height);
      const above = input.top - box.top;
      const top = (window.innerHeight - shortest) / 2 - above - pane.getBoundingClientRect().top;
      const room = Math.max(0, pane.clientHeight - box.height);
      pane.style.setProperty('--son-start-top', `${Math.min(room, Math.max(0, top))}px`);
    };
    const observer = new ResizeObserver(balance);
    for (const element of [pane, drop, field]) observer.observe(element);
    balance();
    return () => {
      observer.disconnect();
      pane.style.removeProperty('--son-start-top');
    };
  }, [where]);
  return where.session ? null : <span hidden data-son-layout="" ref={anchor} />;
}
