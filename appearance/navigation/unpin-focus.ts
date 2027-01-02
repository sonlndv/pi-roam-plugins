import { sectionReturn, type Layout } from './section-layout.ts';

type Rail = {
  readonly rail: HTMLElement;
  readonly recentBand: string;
  readonly recentHeader: HTMLElement;
  readonly recentToggle: HTMLButtonElement;
  readonly projectsHeader: HTMLElement;
  readonly projectsToggle: HTMLButtonElement;
  readonly chatRows: ReadonlyMap<string, HTMLElement>;
  /** The list and model while the rail is grouped. */
  readonly now: () =>
    | {
        readonly list: Element;
        readonly ready: boolean;
        readonly sessionOrder: readonly string[];
        readonly layouts: ReadonlyMap<string, Layout>;
      }
    | undefined;
};

/** Unpinning a chat by keyboard removes the focused row. Hand focus to the chat, or to the fold or filter hiding it. */
export function mountUnpinFocus({ rail, recentBand, recentHeader, recentToggle, projectsHeader, projectsToggle, chatRows, now }: Rail) {
  const doc = rail.ownerDocument;
  const view = doc.defaultView;
  let unpin: { source: HTMLElement; menu: HTMLElement; id: string; fold: HTMLButtonElement } | undefined;
  let handoffFrame: number | undefined;
  const cancel = () => {
    unpin = undefined;
    unpinMenuObserver.disconnect();
    unpinSourceObserver.disconnect();
    if (handoffFrame !== undefined) view?.cancelAnimationFrame(handoffFrame);
    handoffFrame = undefined;
  };
  const unpinMenuObserver = new MutationObserver(() => {
    // A refused action leaves an error in its menu. Don't reuse it for a later update to the same row.
    if (unpin?.menu.querySelector('[data-error-line]')) cancel();
  });
  const onFocusIn = (event: FocusEvent) => {
    if (
      unpin &&
      event.target instanceof Node &&
      !unpin.menu.contains(event.target) &&
      !unpin.source.contains(event.target)
    ) {
      // Pi may focus the returning row a frame before our filter hides it.
      if (event.target instanceof HTMLElement && event.target.dataset.codingRow === unpin.id) return;
      cancel();
    }
  };
  const onUnpin = (event: MouseEvent) => {
    const groups = now();
    if (!groups || event.detail !== 0 || !(event.target instanceof Element)) return;
    const action = event.target.closest('[data-coding-action="pi.coding.unpin"]');
    if (!action || doc.activeElement !== action || action.getAttribute('aria-disabled') === 'true') return;
    // The keyboard popup is portaled. Its labelled trigger identifies the exact native Pinned row and rail.
    const menu = action.closest<HTMLElement>('[data-coding-menu]');
    const trigger = menu && doc.getElementById(menu.getAttribute('aria-labelledby') ?? '');
    const source = trigger?.closest<HTMLElement>('[data-coding-pinned-item]');
    const id = source?.dataset.codingPinnedItem;
    if (menu && trigger?.getAttribute('aria-controls') === menu.id && source?.closest('[data-coding-rail]') === rail && id) {
      // The root model includes pinned chats even when Pi omits them from the tree.
      // A folded project may not render its children at all.
      const fold = groups.ready && !groups.sessionOrder.includes(id) ? projectsToggle : recentToggle;
      if (fold === projectsToggle && fold.getAttribute('aria-expanded') !== 'false'
          && !projectsHeader.querySelector('[data-active-tag]')) return;
      cancel();
      unpin = { source, menu, id, fold };
      unpinMenuObserver.observe(menu, { childList: true, subtree: true });
      for (let parent = source.parentElement; parent && parent !== rail; parent = parent.parentElement) {
        unpinSourceObserver.observe(parent, { childList: true });
      }
    }
  };
  const finish = () => {
    if (!unpin || unpin.source.isConnected || handoffFrame !== undefined || !view) return;
    const { id, fold } = unpin;
    if (fold === recentToggle && !chatRows.has(id)) return;
    // Let Pi restore a visible row first. A fold or filter can hide the returned chat.
    handoffFrame = view.requestAnimationFrame(() => {
      cancel();
      const project = fold === projectsToggle;
      const row = project
        ? rail.querySelector<HTMLElement>(`[data-coding-item="${CSS.escape(id)}"]`)
        : chatRows.get(id);
      if (!project && row?.parentElement !== now()?.list) return;
      const hidden = row?.closest('[data-chat-hidden], [data-out-of-scope]');
      if (doc.activeElement !== doc.body && !(hidden && row?.contains(doc.activeElement))) return;
      const target = !project && hidden && sectionReturn(now()?.layouts.get(recentBand), id);
      if (target) target.focus();
      else if (fold.getAttribute('aria-expanded') === 'false') {
        if (fold.getClientRects().length) fold.focus();
      } else if (project) {
        projectsHeader.querySelector<HTMLElement>('[data-tag-trigger][data-active-tag]')?.focus();
      } else if (hidden) {
        recentHeader.querySelector<HTMLElement>('[data-chat-organizer]')?.focus();
      }
    });
  };
  const unpinSourceObserver = new MutationObserver(finish);
  const cancelOn = ['keydown', 'pointerdown'] as const;
  view?.addEventListener('blur', cancel);
  doc.addEventListener('click', onUnpin, true);
  doc.addEventListener('focusin', onFocusIn, true);
  for (const type of cancelOn) doc.addEventListener(type, cancel, true);
  return {
    cancel,
    /** Call after the rows are in place. */
    finish,
    dispose() {
      cancel();
      view?.removeEventListener('blur', cancel);
      doc.removeEventListener('click', onUnpin, true);
      doc.removeEventListener('focusin', onFocusIn, true);
      for (const type of cancelOn) doc.removeEventListener(type, cancel, true);
    },
  };
}
