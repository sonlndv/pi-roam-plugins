import { bandId, type BandKind } from './project-filter.ts';
import { arrangeChats, detachChat, type Layout } from './section-layout.ts';

const places = ':scope > [data-coding-browse] > [data-coding-section="pi.coding.places"]';
export const nativeRow = '[data-coding-item-of="place"],[data-coding-item-of="session"]';

export function bandOf(item: HTMLElement) {
  const parent = item.parentElement?.parentElement?.getAttribute('data-coding-level');
  const kind = item.dataset.codingItemOf;
  return parent && (kind === 'place' || kind === 'session') ? bandId(parent, kind) : undefined;
}

type ListState = { native: Element[]; headers: Set<Element> };

// A new host row is inserted before its next known sibling, even while
// section order puts that sibling somewhere else on screen.
function nativeOrder(previous: Element[], children: Element[]) {
  const live = new Set(children);
  const kept = previous.filter((item) => live.has(item));
  if (kept.length === children.length) return kept;
  const known = new Set(kept);
  const before = new Map<Element, Element[]>();
  let added: Element[] = [];
  for (const item of children) {
    if (!known.has(item)) added.push(item);
    else if (added.length) {
      before.set(item, added);
      added = [];
    }
  }
  return kept.flatMap((item) => [...(before.get(item) ?? []), item]).concat(added);
}

// Root ordering belongs to mountProjectOrder. Here we place nested rows and mask all levels.
export function mountLocalBands(rail: HTMLElement, root: string, rootIdentityChanged: () => void) {
  let layouts: ReadonlyMap<string, Layout> = new Map();
  let visible: ReadonlySet<string> | undefined;
  let hidden = new Set<HTMLElement>();
  const lists = new Map<Element, ListState>();
  const rows = new Map<string, HTMLElement>();
  let tree: Element | null = null;
  const observer = new MutationObserver((records) => {
    if (
      records.some(
        ({ type, target }) =>
          type === 'attributes' &&
          target.parentElement?.parentElement?.getAttribute('data-coding-level') === root,
      )
    )
      rootIdentityChanged();
    sync();
  });
  const rootObserver = new MutationObserver(bind);
  function bind() {
    const next = rail.querySelector(places);
    rootObserver.disconnect();
    rootObserver.observe(rail, { childList: true });
    const browse = rail.querySelector(':scope > [data-coding-browse]');
    if (browse) rootObserver.observe(browse, { childList: true });
    if (tree === next) return;
    observer.disconnect();
    tree = next;
    if (tree)
      observer.observe(tree, {
        childList: true,
        subtree: true,
        attributeFilter: ['data-coding-item', 'data-coding-item-of', 'data-coding-level'],
      });
    sync();
  }
  function sync() {
    rows.clear();
    const live = new Set<Element>();
    const nextHidden = new Set<HTMLElement>();
    for (const level of tree?.querySelectorAll<HTMLElement>('[data-coding-level]') ?? []) {
      const parent = level.dataset.codingLevel;
      const list = level.firstElementChild;
      if (!parent || list?.localName !== 'ul') continue;
      if (parent === root && !visible) continue;
      const children = [...list.children].filter((item) => !item.hasAttribute('data-chat-group'));
      const levelRows = children.filter(
        (item): item is HTMLElement => item instanceof HTMLElement && item.matches(nativeRow),
      );
      if (visible) {
        for (const row of levelRows) {
          if (row.dataset.codingItemOf !== 'place') continue;
          const id = row.dataset.codingItem;
          if (!id || !visible.has(id)) nextHidden.add(row);
        }
      }
      if (parent === root) continue;
      for (const row of levelRows) if (row.dataset.codingItem) rows.set(row.dataset.codingItem, row);
      const place = layouts.get(bandId(parent, 'place'));
      const chat = layouts.get(bandId(parent, 'session'));
      if (!place && !chat && !lists.has(list)) continue;
      live.add(list);
      const state = lists.get(list) ?? { native: children, headers: new Set<Element>() };
      state.native = nativeOrder(state.native, children);
      const nextHeaders = new Set<Element>();
      const arranged = (kind: BandKind, layout?: Layout) => {
        const band = bandId(parent, kind);
        const native = state.native.filter((item) => item.getAttribute('data-coding-item-of') === kind);
        const next = arrangeChats(native, layout, band);
        for (const node of next) if (node.hasAttribute('data-chat-group')) nextHeaders.add(node);
        return next;
      };
      const sessions = arranged('session', chat);
      const workspaces = arranged('place', place);
      for (const header of state.headers) if (!nextHeaders.has(header)) header.remove();
      writeRows(list, [...children.filter((item) => !item.matches(nativeRow)), ...sessions, ...workspaces]);
      state.headers = nextHeaders;
      if (place || chat) lists.set(list, state);
      else lists.delete(list);
    }
    for (const [list, state] of lists)
      if (!live.has(list)) {
        for (const header of state.headers) header.remove();
        list.querySelectorAll(`:scope > :is(${nativeRow})`).forEach(detachChat);
        lists.delete(list);
      }
    for (const row of hidden) if (!nextHidden.has(row)) row.removeAttribute('data-out-of-scope');
    for (const row of nextHidden) if (!hidden.has(row)) row.setAttribute('data-out-of-scope', '');
    hidden = nextHidden;
  }
  bind();
  return {
    rows,
    update(next: ReadonlyMap<string, Layout>, items?: ReadonlySet<string>) {
      if (layouts === next && visible === items) return;
      visible = items;
      layouts = next;
      sync();
    },
    dispose() {
      rootObserver.disconnect();
      observer.disconnect();
      layouts = new Map();
      visible = undefined;
      sync();
      rows.clear();
    },
  };
}

// Never reparent a host-owned node. Only plugin-owned headings and empty states may move in from outside.
export function writeRows(list: Element, next: readonly Element[], owned?: ReadonlySet<Element>) {
  const focus = list.ownerDocument.activeElement;
  const target = list as Element & { moveBefore?: (node: Node, before: Node | null) => void };
  let before: Element | null = null;
  for (const item of next.toReversed()) {
    const header = owned?.has(item) || item.hasAttribute('data-chat-group');
    if (item.parentElement !== list && !header) continue;
    if (
      (header || item.matches(nativeRow)) &&
      (item.parentElement !== list || item.nextElementSibling !== before)
    ) {
      if (item.parentElement === list && target.moveBefore) target.moveBefore(item, before);
      else list.insertBefore(item, before);
    }
    before = item;
  }
  if (focus instanceof HTMLElement && list.contains(focus) && list.ownerDocument.activeElement !== focus)
    focus.focus({ preventScroll: true });
}
