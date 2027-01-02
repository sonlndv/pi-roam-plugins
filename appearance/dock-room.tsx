import type { ComposerButtonProps } from '@earendil-works/pi-roam/v1/web/transcript';
import { useLayoutEffect, useRef } from 'react';

const KEY = 'son.appearance.dock-room';
const ROOM = '--son-dock-room';

/** Keeps the height of an empty message box on this device, so the next chat can leave its room (arrival.css). */
export function DockRoom({ where }: ComposerButtonProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = anchor.current?.closest('[data-main-foot]')?.querySelector<HTMLElement>(':scope > [data-composer]');
    if (!box) return;
    const observer = new ResizeObserver(() => {
      if (!box.matches('[data-empty]') || box.matches('[data-keyboard-up]') || !box.offsetHeight) return;
      const room = `${box.offsetHeight}px`;
      const { style } = document.documentElement;
      if (style.getPropertyValue(ROOM) === room) return;
      style.setProperty(ROOM, room);
      try {
        localStorage.setItem(KEY, room);
      } catch {
        // Storage can be off. The room then lasts until the page closes.
      }
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [where.session]);
  return where.session ? <span hidden data-son-layout="" ref={anchor} /> : null;
}

/** Before the first chat of a page: the height from the last visit. */
export function restoreDockRoom() {
  let room: string | null = null;
  try {
    room = localStorage.getItem(KEY);
  } catch {
    // Storage can be off.
  }
  if (room && /^\d{2,3}px$/.test(room)) document.documentElement.style.setProperty(ROOM, room);
}
