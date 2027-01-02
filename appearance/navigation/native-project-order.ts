import { arrangeChats, detachChat, type Layout } from './section-layout.ts';
import { mountLocalBands, bandOf, writeRows, nativeRow } from './local-bands.ts';
import { bandId } from './project-filter.ts';
import { bindDragLabel } from './link-drag.ts';
import { mountPointerReorder } from './pointer-reorder.ts';
import { mountUnpinFocus } from './unpin-focus.ts';
import styles from './project-rail.module.css';

const ROW = '[data-coding-item-of="place"]';
const SESSION = '[data-coding-item-of="session"]';
const COLLAPSED = 'data-son-recent-collapsed';
const GRIP_OWNER = 'data-son-project-grip-owner';

function childOf(parent: Element | undefined, attribute: string, value = ''): Element | undefined {
  for (let child = parent?.firstElementChild; child; child = child.nextElementSibling) {
    if (child.getAttribute(attribute) === value) return child;
  }
}

function sameOrder(left: readonly string[], right: readonly string[]) {
  return left === right || (left.length === right.length && left.every((id, index) => id === right[index]));
}

type RootGroups = {
  readonly main: boolean;
  readonly visible: ReadonlySet<string> | undefined;
  readonly movable: (id: string) => boolean;
  readonly pinnedLabel: string;
  readonly projectsLabel: string;
  readonly layouts: ReadonlyMap<string, Layout>;
  readonly recentLabel: string;
  readonly emptyLabel: string;
  readonly recentOpen: boolean;
  readonly toggleRecent: () => void;
  readonly projectsOpen: boolean;
  readonly toggleProjects: () => void;
  readonly startRecent?: () => void;
  readonly ready: boolean;
  readonly placeOrder: readonly string[];
  readonly sessionOrder: readonly string[];
};

// `visible` goes to the nested lists only, so a filter alone never redraws the root order.
const redrawn = [
  'main',
  'layouts',
  'movable',
  'pinnedLabel',
  'projectsLabel',
  'recentLabel',
  'emptyLabel',
  'recentOpen',
  'projectsOpen',
  'ready',
] as const;
const orders = ['placeOrder', 'sessionOrder'] as const;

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


/** Reconcile the stock list in both main and scoped rails. DOM order is also keyboard order.
 * Keep the whole native item, including its open descendants, under its original parent. */
export function mountProjectOrder(
  rail: HTMLElement,
  root: string,
  move: (from: string, target: string, after: boolean) => void,
) {
  let order: readonly string[] = [];
  let ids = new Set<string>();
  let list: Element | undefined;
  let pins: ReadonlySet<string> = new Set();
  let groups: RootGroups | undefined;
  let native: Pick<RootGroups, 'sessionOrder' | 'placeOrder'> | undefined;
  const doc = rail.ownerDocument;
  const projectsHeader = doc.createElement('li');
  const recentHeader = doc.createElement('li');
  const empty = doc.createElement('li');
  const heading = (item: HTMLLIElement) => item.appendChild(doc.createElement('h3'));
  const projectsToggle = heading(projectsHeader).appendChild(doc.createElement('button'));
  projectsToggle.type = 'button';
  projectsToggle.setAttribute('data-projects-toggle', '');
  projectsToggle.ariaExpanded = 'true';
  projectsToggle.onclick = () => groups?.toggleProjects();
  const projectsName = projectsToggle.appendChild(doc.createElement('span'));
  projectsName.className = styles.groupName;
  const projectsTitle = projectsName.appendChild(doc.createElement('span'));
  recentHeader.dataset.chatHeader = '';
  const recentHeading = heading(recentHeader);
  const recentToggle = recentHeading.appendChild(doc.createElement('button'));
  const recentActions = recentHeading.appendChild(doc.createElement('span'));
  const recentName = recentToggle.appendChild(doc.createElement('span'));
  recentName.className = styles.groupName;
  const recentTitle = recentName.appendChild(doc.createElement('span'));
  // Pi renders a Pinned heading only when there are native chat pins.
  // Project pins stay above the Projects fold.
  const pinHeader = doc.createElement('li');
  const pinLabel = heading(pinHeader);
  const pinTitle = pinLabel.appendChild(doc.createElement('span'));
  pinHeader.className = styles.pinHeader;
  pinLabel.setAttribute('data-project-pin-label', '');
  const ownItems = new Set<Element>([pinHeader, projectsHeader, recentHeader, empty]);
  const toggle = () => groups?.toggleRecent();
  const recentStart = doc.createElement('button');
  recentStart.type = 'button';
  recentStart.dataset.newLocalChat = '';
  recentStart.title = 'New chat without a project';
  recentStart.onclick = () => groups?.startRecent?.();
  projectsHeader.className = styles.projectsHeader;
  recentHeader.className = styles.recentHeader;
  empty.className = styles.recentEmpty;
  recentToggle.type = 'button';
  recentToggle.addEventListener('click', toggle);
  let groupedList: Element | undefined;
  const local = mountLocalBands(rail, root, () => sync());
  const recentBand = bandId(root, 'session');
  const workspaceBand = bandId(root, 'place');
  recentHeader.dataset.chatBand = recentBand;
  const chatRows = new Map<string, HTMLElement>();
  const unpinFocus = mountUnpinFocus({
    rail,
    recentBand,
    recentHeader,
    recentToggle,
    projectsHeader,
    projectsToggle,
    chatRows,
    now: () => (groups?.main && groupedList ? { ...groups, list: groupedList } : undefined),
  });
  const clearGroups = () => {
    unpinFocus.cancel();
    groupedList?.querySelectorAll(':scope > [data-coding-item-of]').forEach(detachChat);
    groupedList?.removeAttribute(COLLAPSED);
    groupedList?.removeAttribute('data-son-groups');
    rail.removeAttribute('data-son-grouped');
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
  const band = (id: string) => (pins.has(id) ? 'pinned' : 'regular');
  const sync = () => {
    if (groupedList && (groupedList !== list || !groups?.main)) clearGroups();
    for (const item of rows.keys()) {
      if (item.parentElement !== list || order.length < 2 || projectId(item) === undefined) {
        item.removeAttribute(GRIP_OWNER);
      }
    }
    rows.clear();
    chatRows.clear();
    if (!list || !rail.contains(list) || !groups) return;
    const chats = groups.layouts.get(recentBand);
    const workspaces = groups.layouts.get(workspaceBand);
    const headers = new Set([...(chats?.zones ?? []), ...(workspaces?.zones ?? [])].flatMap((z) => z.header ? [z.header] : []));
    for (const old of ownItems)
      if (old instanceof HTMLLIElement && old.hasAttribute('data-chat-group') && !headers.has(old)) {
        old.remove();
        ownItems.delete(old);
      }
    headers.forEach((h) => ownItems.add(h));
    const items: Element[] = [];
    const byId = new Map<string, Element>();
    for (const item of list.children) {
      if (ownItems.has(item)) continue;
      items.push(item);
      const id = projectId(item);
      if (id === undefined) continue;
      rows.set(item, id);
      byId.set(id, item);
      item.toggleAttribute(GRIP_OWNER, order.length >= 2 && groups.movable(id) && !workspaces?.manual);
    }
    const wanted: Element[] = [];
    for (const id of order) {
      const item = byId.get(id);
      if (item) wanted.push(item);
    }
    const nativePlaces = modelOrder(items, ROW, groups.placeOrder);
    const sessions = modelOrder(items, SESSION, groups.sessionOrder);
    for (const row of [...nativePlaces, ...sessions])
      if (row instanceof HTMLElement && row.dataset.codingItem) chatRows.set(row.dataset.codingItem, row);
    const pinned = (item: Element) => groups?.main && pins.has(rows.get(item) ?? '');
    const pinnedRows = wanted.filter(pinned);
    const places = fillProjectSlots(nativePlaces.filter((item) => !pinned(item)), isProject, wanted);
    const placeRows = arrangeChats(places, workspaces, workspaceBand);
    const sessionRows = arrangeChats(sessions, chats, recentBand, groups.main ? recentHeader : undefined);
    for (const h of headers) if (!placeRows.includes(h) && !sessionRows.includes(h)) h.remove();
    const content = items.filter((item) => !item.matches(nativeRow));
    let expected: Element[];
    if (groups.main) {
      for (const pin of pinnedRows) detachChat(pin);
      if (!pinnedRows.length) pinHeader.remove();
      if (pinTitle.textContent !== groups.pinnedLabel) pinTitle.textContent = groups.pinnedLabel;
      const pins = pinnedRows.length ? [pinHeader, ...pinnedRows] : [];
      expected = [...content, ...pins, projectsHeader, ...placeRows, ...sessionRows];
      if (groups.ready && groups.recentOpen && recentHeader.hasAttribute('data-chat-empty')) {
        if (empty.textContent !== groups.emptyLabel) empty.textContent = groups.emptyLabel;
        expected.push(empty);
      } else empty.remove();
      if (projectsTitle.textContent !== groups.projectsLabel)
        projectsTitle.textContent = groups.projectsLabel;
      if (recentTitle.textContent !== groups.recentLabel) recentTitle.textContent = groups.recentLabel;
      if (groups.startRecent) {
        if (!recentStart.parentNode) {
          recentStart.append(recentName);
          recentToggle.before(recentStart, recentActions);
        }
        const label = `${groups.recentLabel}: ${recentStart.title}`;
        if (recentStart.getAttribute('aria-label') !== label) recentStart.setAttribute('aria-label', label);
        if (recentToggle.getAttribute('aria-label') !== groups.recentLabel)
          recentToggle.setAttribute('aria-label', groups.recentLabel);
      } else if (recentStart.parentNode) {
        recentToggle.prepend(recentName);
        recentToggle.removeAttribute('aria-label');
        recentStart.remove();
        recentToggle.after(recentActions);
      }
      const unfolded = String(groups.projectsOpen);
      if (projectsToggle.getAttribute('aria-expanded') !== unfolded)
        projectsToggle.setAttribute('aria-expanded', unfolded);
      const expanded = String(groups.recentOpen);
      if (recentToggle.getAttribute('aria-expanded') !== expanded)
        recentToggle.setAttribute('aria-expanded', expanded);
      groupedList = list;
      list.toggleAttribute('data-son-groups', true);
      rail.toggleAttribute('data-son-grouped', true);
      list.toggleAttribute(COLLAPSED, !groups.recentOpen);
      unpinFocus.finish();
    } else expected = [...content, ...sessionRows, ...placeRows];
    writeRows(list, expected, ownItems);
    listObserver.takeRecords();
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
  const stopLabel = bindDragLabel(rail);
  bindList();
  return {
    rail,
    bandOf,
    rowOf: (id: string) => chatRows.get(id) ?? local.rows.get(id),
    projectsToggle,
    projectsHeader,
    projectsName,
    recentName,
    recentHeader,
    recentActions,
    recentToggle,
    update(nextOrder: readonly string[], nextPins: ReadonlySet<string>, nextGroups: RootGroups) {
      const orderChanged = !sameOrder(order, nextOrder);
      const pinsChanged =
        groups !== undefined && (pins.size !== nextPins.size || [...pins].some((id) => !nextPins.has(id)));
      const before = groups;
      const groupsChanged =
        !before ||
        Boolean(before.startRecent) !== Boolean(nextGroups.startRecent) ||
        redrawn.some((field) => before[field] !== nextGroups[field]) ||
        orders.some((field) => !sameOrder(before[field], nextGroups[field]));
      if (orderChanged) {
        order = nextOrder;
        ids = new Set(order);
      }
      pins = nextPins;
      groups = nextGroups;
      if (groups.ready) native = { sessionOrder: groups.sessionOrder, placeOrder: groups.placeOrder };
      local.update(groups.layouts, groups.visible);
      if (orderChanged || pinsChanged || groupsChanged) sync();
    },
    dispose() {
      stopPointer();
      stopLabel();
      shapeObserver.disconnect();
      listObserver.disconnect();
      recentToggle.removeEventListener('click', toggle);
      recentStart.onclick = null;
      clearGroups();
      unpinFocus.dispose();
      local.dispose();
      if (list && rail.contains(list)) {
        const items = [...list.children];
        items.filter((row) => row.matches(nativeRow)).forEach(detachChat);
        writeRows(list, [
          ...items.filter((row) => !row.matches(nativeRow)),
          ...modelOrder(items, SESSION, native?.sessionOrder ?? []),
          ...modelOrder(items, ROW, native?.placeOrder ?? []),
        ]);
      }
      for (const row of rows.keys()) row.removeAttribute(GRIP_OWNER);
      rows.clear();
      chatRows.clear();
    },
  };
}
