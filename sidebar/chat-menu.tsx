// Keep Coding's own actions, including its private Pin/Unpin calls. The plugin
// contributes only navigation. Hide secondary rows in place, never mirror clicks,
// clone commands, or synthesize capabilities. Guard the Pi 1.11 markup contract.
import { useLayoutEffect, useRef } from 'react';
import { ArrowBackIcon, ChevronRightIcon } from '@earendil-works/pi-roam/v1/web';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import type { RailAction } from '@earendil-works/pi-roam/v1/web/coding';
import { sidebarPlugin } from './plugin.ts';
import { messages } from './messages.ts';

const more = sidebarPlugin.id('more'),
  back = sidebarPlugin.id('back');
const main = new Set(['pi.coding.pin', 'pi.coding.unpin', 'pi.coding.rename', more]);
const action = '[data-coding-action]';
const overlay = '[data-coding-menu],[data-coding-context-menu],[data-coding-menu-sheet]';
function Back() {
  return <ArrowBackIcon />;
}
function More() {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const menu = anchor.current?.closest<HTMLElement>(overlay);
    if (!menu) return;
    const forward = menu.querySelector<HTMLElement>(`[data-coding-action="${more}"]`);
    const previous = menu.querySelector<HTMLElement>(`[data-coding-action="${back}"]`);
    if (!forward || !previous) return;
    let nested = false;
    let label: Text | undefined;
    function restoreLabel() {
      if (label?.data === 'Move to…') label.data = 'Move…';
      label = undefined;
    }
    const rows = () => Array.from(menu.querySelectorAll<HTMLElement>(action));
    function show() {
      const list = rows();
      // Keep the native control, icon, accessible text and action together.
      const move = list.find((x) => x.dataset.codingAction === 'pi.coding.move');
      const leaf = move?.querySelector(':scope > span:nth-child(2)')?.firstChild;
      if (leaf instanceof Text && leaf.data === 'Move…') {
        restoreLabel();
        label = leaf;
        label.data = 'Move to…';
      }
      const available = list.some(
        (x) => x.dataset.codingAction !== back && !main.has(x.dataset.codingAction ?? ''),
      );
      if (!available) nested = false;
      for (const row of list) {
        const id = row.dataset.codingAction ?? '';
        const hide = available ? main.has(id) === nested : id === more || id === back;
        row.toggleAttribute('data-sidebar-folded', hide);
      }
    }
    const turn = (event: Event) => {
      if (!(event.target instanceof Element)) return;
      const target = event.target.closest(action);
      if (target !== forward && target !== previous) return;
      if (target.matches(':disabled,[aria-disabled="true"]')) return;
      event.preventDefault();
      event.stopPropagation();
      nested = target === forward;
      show();
      const next = nested ? previous : forward;
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest' });
    };
    const key = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof Element)) return;
      const item = e.target.closest<HTMLElement>(action);
      if (!item) return;
      if (e.key === 'Enter' || e.key === ' ') {
        turn(e);
        return;
      }
      const list = rows().filter(
        (el) => el.getClientRects().length && !el.matches(':disabled,[aria-disabled=true]'),
      );
      const at = list.indexOf(item);
      if (at < 0) return;
      const destinations: Record<string, number> = {
        ArrowDown: at + 1,
        ArrowUp: at - 1,
        End: list.length - 1,
        Home: 0,
      };
      const to = destinations[e.key];
      if (to === undefined) return;
      e.preventDefault();
      e.stopPropagation();
      list[(to + list.length) % list.length]?.focus();
    };
    menu.setAttribute('data-sidebar-chat-menu', '');
    show();
    const observer = new MutationObserver(show);
    observer.observe(menu, { childList: true, subtree: true });
    menu.addEventListener('click', turn, true);
    menu.addEventListener('keydown', key, true);
    return () => {
      observer.disconnect();
      restoreLabel();
      menu.removeEventListener('click', turn, true);
      menu.removeEventListener('keydown', key, true);
      menu.removeAttribute('data-sidebar-chat-menu');
      for (const row of rows()) row.removeAttribute('data-sidebar-folded');
    };
  }, []);
  return (
    <span ref={anchor} style={{ display: 'contents' }}>
      <ChevronRightIcon />
    </span>
  );
}
export const chatGroups: RailAction[] = (['more', 'back'] as const).map((which) => ({
  id: sidebarPlugin.id(which),
  title: messages.message(which),
  order: which === 'more' ? 35 : 0,
  icon: which === 'more' ? More : Back,
  appliesTo: (row) =>
    row.kind === 'workspace' &&
    row.workspaceKind === SessionWorkspace.name &&
    row.presence.kind === 'present',
  // Nonvisual consumers have no overlay or secondary level to navigate.
  run: async () => {},
}));
