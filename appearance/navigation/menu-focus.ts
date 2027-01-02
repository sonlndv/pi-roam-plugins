import type { KeyboardEvent } from 'react';
import { composing } from './composing.ts';

export function moveMenuFocus(event: KeyboardEvent<HTMLElement>, search = false) {
  const { key, target, currentTarget } = event;
  if (event.altKey || event.metaKey || event.ctrlKey || composing(event)) return;
  const arrow = key === 'ArrowUp' || key === 'ArrowDown';
  if (!arrow && key !== 'Home' && key !== 'End') return;
  if (target instanceof HTMLInputElement && !(search && arrow)) return;
  const controls = [
    ...currentTarget.querySelectorAll<HTMLElement>('button:enabled,a[href],input:enabled'),
  ].filter((el) => el.getClientRects().length && !el.closest('[inert]'));
  if (!controls.length) return;
  event.preventDefault();
  const at = controls.indexOf(currentTarget.ownerDocument.activeElement as HTMLElement);
  const next = key === 'Home' ? 0 : key === 'End' ? -1 : key === 'ArrowUp' ? Math.max(at, 0) - 1 : at + 1;
  controls[(next + controls.length) % controls.length]?.focus();
}
