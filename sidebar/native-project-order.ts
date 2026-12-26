import { mountPointerReorder } from './pointer-reorder.ts';
import styles from './project-rail.module.css';

const RAIL = '[data-coding-rail]';
const ROW = '[data-coding-item-of="place"]';
const SESSION = '[data-coding-item-of="session"]';
const COLLAPSED = 'data-son-recent-collapsed';
const GRIP_OWNER = 'data-son-project-grip-owner';

type ProjectList = Element & { moveBefore?: (node: Node, before: Node | null) => void };

function childOf(parent: Element | undefined, attribute: string, value = ''): Element | undefined {
  for (let child = parent?.firstElementChild; child; child = child.nextElementSibling) {
    if (child.getAttribute(attribute) === value) return child;
  }
}

function sameOrder(left: readonly string[], right: readonly string[]) {
  return left === right || (left.length === right.length && left.every((id, index) => id === right[index]));
}

type RootGroups = {
  readonly movable: (id: string) => boolean;
  readonly pinnedLabel: string;
  readonly projectsLabel: string;
  readonly recentLabel: string;
  readonly emptyLabel: string;
  readonly recentOpen: boolean;
  readonly toggleRecent: () => void;
  readonly ready: boolean;
  readonly placeOrder: readonly string[];
  readonly sessionOrder: readonly string[];
};

/** Host placements use its ungrouped React tree. Recover the model order, but only for native rows Pi rendered. */
function modelOrder(items: readonly Element[], row: string, order: readonly string[]) {
  const visible = new Map(
    items
      .filter((item): item is HTMLElement => item instanceof HTMLElement && item.matches(row))
      .map((item) => [item.dataset.codingItem, item]),
  );
  return order
    .flatMap((id) => {
      const item = visible.get(id);
      visible.delete(id);
      return item ? [item] : [];
    })
    .concat([...visible.values()]);
}

/** Permute only the project slots that exist in this band; leave any unlisted projects in native order at the end. */
function fillProjectSlots(
  items: readonly Element[],
  isProject: (item: Element) => boolean,
  wanted: readonly Element[],
) {
  const remaining = new Set(items.filter(isProject));
  const ordered = [...wanted.filter((item) => remaining.delete(item)), ...remaining].values();
  return items.map((item) => (isProject(item) ? (ordered.next().value ?? item) : item));
}

const TYPE = 'application/x-son-sidebar-project';
const TARGET = 'data-son-project-drop';

/** Reconcile projects and (at Pi's root only) chat groups in the stock list. DOM order is also keyboard order.
 * Keep the whole native item, including its open descendants, under its original parent. */
export function mountProjectOrder(
  rail: HTMLElement,
  root: string,
  move: (from: string, target: string, after: boolean) => void,
) {
  let order: readonly string[] = [];
  let ids = new Set<string>();
  let list: ProjectList | undefined;
  let pins: ReadonlySet<string> = new Set();
  let groups: RootGroups | undefined;
  const doc = rail.ownerDocument;
  const view = doc.defaultView;
  const projectsHeader = doc.createElement('li');
  const recentHeader = doc.createElement('li');
  const empty = doc.createElement('li');
  const heading = (item: HTMLLIElement) => item.appendChild(doc.createElement('h3'));
  const projectsToggle = heading(projectsHeader).appendChild(doc.createElement('button'));
  projectsToggle.type = 'button';
  projectsToggle.setAttribute('data-projects-toggle', '');
  projectsToggle.setAttribute('aria-expanded', 'true');
  projectsToggle.onclick = () =>
    projectsToggle.setAttribute(
      'aria-expanded',
      String(projectsToggle.getAttribute('aria-expanded') !== 'true'),
    );
  const projectsName = projectsToggle.appendChild(doc.createElement('span'));
  projectsName.className = styles.groupName;
  const projectsTitle = projectsName.appendChild(doc.createElement('span'));
  const recentToggle = heading(recentHeader).appendChild(doc.createElement('button'));
  const recentName = recentToggle.appendChild(doc.createElement('span'));
  recentName.className = styles.groupName;
  const recentTitle = recentName.appendChild(doc.createElement('span'));
  // Pi renders a Pinned heading only when there are native chat pins.
  // Project pins stay in their own React parent, above the Projects fold.
  const pinHeader = doc.createElement('li');
  const pinLabel = heading(pinHeader);
  const pinTitle = pinLabel.appendChild(doc.createElement('span'));
  pinHeader.className = styles.pinHeader;
  pinLabel.setAttribute('data-project-pin-label', '');
  const ownItems = new Set<Element>([pinHeader, projectsHeader, recentHeader, empty]);
  const toggle = () => groups?.toggleRecent();
  projectsHeader.className = styles.projectsHeader;
  recentHeader.className = styles.recentHeader;
  empty.className = styles.recentEmpty;
  recentToggle.type = 'button';
  recentToggle.addEventListener('click', toggle);
  let groupedList: Element | undefined;
  let unpin: { source: HTMLElement; menu: HTMLElement; id: string } | undefined;
  let handoffFrame: number | undefined;
  const cancelHandoff = () => {
    unpin = undefined;
    unpinMenuObserver.disconnect();
    unpinSourceObserver.disconnect();
    if (handoffFrame !== undefined) view?.cancelAnimationFrame(handoffFrame);
    handoffFrame = undefined;
  };
  const unpinMenuObserver = new MutationObserver(() => {
    // A refused action leaves an error in its menu. Don't reuse it for a later update to the same row.
    if (unpin?.menu.querySelector('[data-error-line]')) cancelHandoff();
  });
  const onFocusIn = (event: FocusEvent) => {
    if (
      unpin &&
      event.target instanceof Node &&
      !unpin.menu.contains(event.target) &&
      !unpin.source.contains(event.target)
    ) {
      cancelHandoff();
    }
  };
  const onUnpin = (event: MouseEvent) => {
    if (
      groups?.recentOpen !== false ||
      !groupedList ||
      event.detail !== 0 ||
      !(event.target instanceof Element)
    )
      return;
    const action = event.target.closest('[data-coding-action="pi.coding.unpin"]');
    if (!action || doc.activeElement !== action || action.getAttribute('aria-disabled') === 'true') return;
    // The keyboard popup is portaled. Its labelled trigger identifies the exact native Pinned row and rail.
    const menu = action.closest<HTMLElement>('[data-coding-menu]');
    const trigger = menu && doc.getElementById(menu.getAttribute('aria-labelledby') ?? '');
    const source = trigger?.closest<HTMLElement>('[data-coding-pinned-item]');
    const id = source?.dataset.codingPinnedItem;
    if (menu && trigger?.getAttribute('aria-controls') === menu.id && source?.closest(RAIL) === rail && id) {
      cancelHandoff();
      unpin = { source, menu, id };
      unpinMenuObserver.observe(menu, { childList: true, subtree: true });
      for (let parent = source.parentElement; parent && parent !== rail; parent = parent.parentElement) {
        unpinSourceObserver.observe(parent, { childList: true });
      }
    }
  };
  const finishHandoff = (list: Element, items: Iterable<Element>) => {
    if (!unpin || unpin.source.isConnected || handoffFrame !== undefined || !view) return;
    const id = unpin.id;
    let destination: Element | undefined;
    for (const item of items) {
      if (item.matches(SESSION) && item.getAttribute('data-coding-item') === id) {
        destination = item;
        break;
      }
    }
    if (!destination) return;
    // Let Pi's own handoff finish first. Only fill the gap for this chat returning behind Recent's fold.
    handoffFrame = view.requestAnimationFrame(() => {
      cancelHandoff();
      if (
        list.hasAttribute(COLLAPSED) &&
        destination?.parentElement === list &&
        doc.activeElement === doc.body &&
        recentToggle.getClientRects().length
      )
        recentToggle.focus();
    });
  };
  const unpinSourceObserver = new MutationObserver(() => {
    if (groupedList) finishHandoff(groupedList, groupedList.children);
  });
  const clearGroups = () => {
    cancelHandoff();
    groupedList?.removeAttribute(COLLAPSED);
    groupedList = undefined;
    for (const item of ownItems) item.remove();
  };
  const rows = new Map<Element, string>();
  const isProject = (item: Element) => rows.has(item);
  const projectId = (node: Node) => {
    if (node instanceof HTMLElement && node.matches(ROW)) {
      const id = node.dataset.codingItem;
      if (id !== undefined && ids.has(id)) return id;
    }
  };
  let active: HTMLElement | undefined;
  let dragging: string | undefined;
  const band = (id: string) => (pins.has(id) ? 'pinned' : 'regular');
  const clear = () => {
    active?.removeAttribute(TARGET);
    active = undefined;
  };
  const sync = () => {
    if (groupedList && (groupedList !== list || !groups)) clearGroups();
    for (const item of rows.keys()) {
      if (item.parentElement !== list || order.length < 2 || projectId(item) === undefined) {
        item.removeAttribute(GRIP_OWNER);
      }
    }
    rows.clear();
    if (!list || !rail.contains(list) || (!groups && !order.length)) return;
    const items: Element[] = [];
    const byId = new Map<string, Element>();
    for (const item of list.children) {
      if (ownItems.has(item)) continue;
      items.push(item);
      const id = projectId(item);
      if (id === undefined) continue;
      rows.set(item, id);
      byId.set(id, item);
      item.toggleAttribute(GRIP_OWNER, order.length >= 2 && (groups?.movable(id) ?? true));
    }
    const wanted: Element[] = [];
    for (const id of order) {
      const item = byId.get(id);
      if (item) wanted.push(item);
    }
    let expected: Element[];
    if (groups) {
      const nativePlaces = modelOrder(items, ROW, groups.placeOrder);
      const pinned = (item: Element) => pins.has(rows.get(item) ?? '');
      const pinnedRows = wanted.filter(pinned);
      const places = fillProjectSlots(
        nativePlaces.filter((item) => !pinned(item)),
        isProject,
        wanted,
      );
      if (!pinnedRows.length) pinHeader.remove();
      if (pinTitle.textContent !== groups.pinnedLabel) pinTitle.textContent = groups.pinnedLabel;
      const sessions = modelOrder(items, SESSION, groups.sessionOrder);
      // Restore late Things to the prefix by moving workspace items around them, never by moving a Thing.
      const content = items.filter((item) => !item.matches(`${ROW}, ${SESSION}`));
      expected = [
        ...content,
        ...(pinnedRows.length ? [pinHeader, ...pinnedRows] : []),
        projectsHeader,
        ...places,
        recentHeader,
        ...sessions,
      ];
      if (groups.ready && sessions.length === 0 && groups.recentOpen) {
        if (empty.textContent !== groups.emptyLabel) empty.textContent = groups.emptyLabel;
        expected.push(empty);
      } else empty.remove();
      if (projectsTitle.textContent !== groups.projectsLabel)
        projectsTitle.textContent = groups.projectsLabel;
      if (recentTitle.textContent !== groups.recentLabel) recentTitle.textContent = groups.recentLabel;
      const expanded = String(groups.recentOpen);
      if (recentToggle.getAttribute('aria-expanded') !== expanded)
        recentToggle.setAttribute('aria-expanded', expanded);
      groupedList = list;
      list.toggleAttribute(COLLAPSED, !groups.recentOpen);
      if (groups.recentOpen) cancelHandoff();
      else finishHandoff(list, items);
    } else expected = fillProjectSlots(items, isProject, wanted);
    const focus = doc.activeElement;
    let anchor: Element | null = null;
    for (const item of expected.reverse()) {
      const movable = groups ? item.matches(`${ROW}, ${SESSION}`) || ownItems.has(item) : isProject(item);
      if (movable && (item.parentElement !== list || item.nextElementSibling !== anchor)) {
        if (typeof list.moveBefore === 'function' && item.parentElement === list)
          list.moveBefore(item, anchor);
        else list.insertBefore(item, anchor);
      }
      anchor = item;
    }
    listObserver.takeRecords();
    if (focus instanceof HTMLElement && list.contains(focus) && doc.activeElement !== focus) {
      focus.focus({ preventScroll: true });
    }
  };
  const changesOrder = (nodes: NodeList) => {
    for (const node of nodes) {
      if (node instanceof Element && (groups || projectId(node) !== undefined)) return true;
    }
    return false;
  };
  const listObserver = new MutationObserver((records) => {
    if (
      records.some(({ addedNodes, removedNodes }) => changesOrder(addedNodes) || changesOrder(removedNodes))
    )
      sync();
  });
  // Observe the native root list and each direct link to it, never whole project subtrees.
  const bindList = () => {
    const browse = childOf(rail, 'data-coding-browse');
    const section = childOf(browse, 'data-coding-section', 'pi.coding.places');
    const tree = childOf(section, 'data-coding-places', root);
    const level = childOf(tree, 'data-coding-level', root);
    const child = level?.firstElementChild;
    shapeObserver.disconnect();
    for (const part of [rail, browse, section, tree, level]) {
      if (part) shapeObserver.observe(part, { childList: true });
    }
    const next = child?.localName === 'ul' ? child : undefined;
    if (next === list) return;
    listObserver.disconnect();
    list = next;
    if (list) listObserver.observe(list, { childList: true });
    sync();
  };
  const shapeObserver = new MutationObserver(bindList);
  const head = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const row = target.closest<HTMLElement>(ROW);
    const line = row?.firstElementChild;
    const key = row?.hasAttribute(GRIP_OWNER) ? rows.get(row) : undefined;
    return key !== undefined && line instanceof HTMLElement && line.contains(target)
      ? { key, line, group: band(key) }
      : undefined;
  };
  const stopPointer = mountPointerReorder(
    rail,
    `[${GRIP_OWNER}] > :first-child > button[data-coding-fold]`,
    head,
    (from, to, after) => move(from.key, to.key, after),
  );
  const side = (event: DragEvent, line: HTMLElement) => {
    const r = line.getBoundingClientRect();
    return event.clientY >= r.top + r.height / 2 ? 'after' : 'before';
  };
  const start = (event: DragEvent) => {
    const item = head(event.target);
    if (
      !item ||
      !event.dataTransfer ||
      !(event.target instanceof Element) ||
      !event.target.closest('[data-coding-row]')
    )
      return;
    dragging = item.key;
    event.dataTransfer.setData(TYPE, dragging);
    event.dataTransfer.effectAllowed = 'copyMove';
  };
  const over = (event: DragEvent) => {
    const item = head(event.target);
    if (
      !dragging ||
      !item ||
      item.key === dragging ||
      item.group !== band(dragging) ||
      !event.dataTransfer?.types.includes(TYPE)
    ) {
      clear();
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (active !== item.line) {
      clear();
      active = item.line;
    }
    item.line.setAttribute(TARGET, side(event, item.line));
  };
  const leave = (event: DragEvent) => {
    if (!(event.relatedTarget instanceof Node) || !active?.contains(event.relatedTarget)) clear();
  };
  const end = () => {
    clear();
    dragging = undefined;
  };
  const drop = (event: DragEvent) => {
    const item = head(event.target);
    const from = dragging;
    end();
    if (!item || !from || item.group !== band(from) || event.dataTransfer?.getData(TYPE) !== from) return;
    event.preventDefault();
    move(from, item.key, side(event, item.line) === 'after');
  };
  // Pi's delegated React drag handler runs above the rail and marks workspace mentions copy-only.
  // Run after it, retaining that payload while allowing a same-rail reorder to use a move cursor.
  view?.addEventListener('dragstart', start);
  view?.addEventListener('blur', cancelHandoff);
  doc.addEventListener('click', onUnpin, true);
  doc.addEventListener('focusin', onFocusIn, true);
  doc.addEventListener('keydown', cancelHandoff, true);
  doc.addEventListener('pointerdown', cancelHandoff, true);
  const listeners = { dragover: over, dragleave: leave, dragend: end, drop };
  for (const [type, fn] of Object.entries(listeners)) rail.addEventListener(type, fn as EventListener);
  bindList();
  return {
    projectsToggle,
    projectsHeader,
    projectsName,
    recentName,
    recentToggle,
    update(nextOrder: readonly string[], nextPins: ReadonlySet<string>, nextGroups?: RootGroups) {
      const orderChanged = !sameOrder(order, nextOrder);
      const pinsChanged =
        groups !== undefined && (pins.size !== nextPins.size || [...pins].some((id) => !nextPins.has(id)));
      const groupsChanged =
        groups && nextGroups
          ? groups.movable !== nextGroups.movable ||
            groups.pinnedLabel !== nextGroups.pinnedLabel ||
            groups.projectsLabel !== nextGroups.projectsLabel ||
            groups.recentLabel !== nextGroups.recentLabel ||
            groups.emptyLabel !== nextGroups.emptyLabel ||
            groups.recentOpen !== nextGroups.recentOpen ||
            groups.ready !== nextGroups.ready ||
            !sameOrder(groups.placeOrder, nextGroups.placeOrder) ||
            !sameOrder(groups.sessionOrder, nextGroups.sessionOrder)
          : groups !== nextGroups;
      if (orderChanged) {
        order = nextOrder;
        ids = new Set(order);
      }
      pins = nextPins;
      groups = nextGroups;
      if (orderChanged || pinsChanged || groupsChanged) sync();
    },
    dispose() {
      end();
      stopPointer();
      shapeObserver.disconnect();
      listObserver.disconnect();
      recentToggle.removeEventListener('click', toggle);
      clearGroups();
      for (const row of rows.keys()) row.removeAttribute(GRIP_OWNER);
      rows.clear();
      view?.removeEventListener('dragstart', start);
      view?.removeEventListener('blur', cancelHandoff);
      doc.removeEventListener('click', onUnpin, true);
      doc.removeEventListener('focusin', onFocusIn, true);
      doc.removeEventListener('keydown', cancelHandoff, true);
      doc.removeEventListener('pointerdown', cancelHandoff, true);
      for (const [type, fn] of Object.entries(listeners)) rail.removeEventListener(type, fn as EventListener);
    },
  };
}
