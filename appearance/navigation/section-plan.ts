import type { Book } from './placement.ts';
import type { Sort } from './order.ts';

export type SectionView = {
  sort: 'manual' | 'recent' | 'name';
  filter: 'all' | 'unread';
};
export type SectionViews = Readonly<Record<string, SectionView>>;
export const defaults: SectionView = { sort: 'manual', filter: 'all' };

export function viewFor(views: SectionViews, id: string): SectionView {
  return Object.hasOwn(views, id) ? (views[id] ?? defaults) : defaults;
}

export function customized(view: SectionView) {
  return view.sort !== defaults.sort || view.filter !== defaults.filter;
}

type Row = { id: string; band: string; name: string; unread: boolean };
export type PlannedZone = { id: string; folded: boolean; ids: string[]; manual: boolean };
type BandPlan = {
  filtered: boolean;
  manual: boolean;
  known: Map<string, string>;
  zones: PlannedZone[];
};
type Inputs = {
  rows: readonly Row[];
  keys: ReadonlyMap<string, string>;
  book: Book;
  folds: readonly string[];
  pins: ReadonlySet<string>;
  recent: string;
  workspaceBand: string;
  views: SectionViews;
  sort: Sort;
  items?: ReadonlySet<string>;
};

export function foldKey(recent: string, band: string, group: string) {
  return band === recent ? group : `${band}:${group}`;
}

type Placement = { group: string; rank: number };
function placements(book: Book) {
  const index = new Map<string, Placement>();
  book.loose.forEach((key, rank) => index.set(key, { group: '', rank }));
  for (const group of book.groups)
    group.keys.forEach((key, rank) => index.set(key, { group: group.id, rank }));
  return index;
}

function planBand(
  input: Inputs,
  band: string,
  rows: Row[],
  index: Map<string, Placement>,
  folds: Set<string>,
): BandPlan | undefined {
  const { recent, workspaceBand, keys, book, views } = input;
  const rootChats = band === recent;
  const items = band === workspaceBand || band.endsWith(':place') ? input.items : undefined;
  const sorted = band === workspaceBand && input.sort !== 'manual';
  const members = new Map<string, { row: Row; rank: number }[]>();
  const known = new Map<string, string>();
  let grouped = false;
  for (const row of rows) {
    const key = keys.get(row.id);
    const placement = key === undefined ? undefined : index.get(key);
    const group = placement?.group ?? '';
    known.set(row.id, group);
    if (group) grouped = true;
    if (items && !items.has(row.id)) continue;
    const list = members.get(group) ?? [];
    list.push({ row, rank: placement?.rank ?? -1 });
    members.set(group, list);
  }
  if (!rootChats && !grouped) return;

  const zones: PlannedZone[] = [];
  function add(id: string) {
    const membersInZone = members.get(id) ?? [];
    if (id && !rootChats && !membersInZone.length) return;
    const view = rootChats ? viewFor(views, id) : defaults;
    const list = view.filter === 'unread' ? membersInZone.filter(({ row }) => row.unread) : membersInZone;
    const native = sorted || view.sort === 'recent' || !book.groups.length;
    if (view.sort === 'name') {
      list.sort((a, b) => a.row.name.localeCompare(b.row.name) || a.rank - b.rank);
    } else if (!native) {
      list.sort((a, b) => a.rank - b.rank);
    }
    zones.push({
      id,
      ids: list.map(({ row }) => row.id),
      folded: !!id && !items && folds.has(foldKey(recent, band, id)),
      manual: !native && !items && view.sort === 'manual' && view.filter === 'all',
    });
  }
  for (const { id } of book.groups) add(id);
  add('');
  return {
    zones,
    filtered: !!items,
    known,
    manual: zones.some((zone) => zone.manual),
  };
}

export function planSections(input: Inputs) {
  const index = placements(input.book);
  const bands = new Map<string, Row[]>([[input.recent, []]]);
  for (const row of input.rows) {
    if (row.band === input.workspaceBand && input.pins.has(row.id)) continue;
    const rows = bands.get(row.band) ?? [];
    rows.push(row);
    bands.set(row.band, rows);
  }
  const layouts = new Map<string, BandPlan>();
  const folds = new Set(input.folds);
  for (const [band, rows] of bands) {
    const layout = planBand(input, band, rows, index, folds);
    if (layout) layouts.set(band, layout);
  }
  return { layouts, index };
}
