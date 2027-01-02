// "untagged" is a mode, never an assigned tag ID. The empty selection means All.
export type Filter = 'untagged' | readonly string[];
type Tag = { id: string; projects: readonly string[] };

export function choose(current: Filter, id: string): Filter {
  if (!id) return [];
  if (id === 'untagged') return current === 'untagged' ? [] : 'untagged';
  if (current === 'untagged') return [id];
  return current.includes(id) ? current.filter((key) => key !== id) : [...current, id];
}

export function reconcile(current: Filter, tags: readonly Tag[]): Filter {
  if (current === 'untagged' || !current.length) return current;
  const available = new Set(tags.map((t) => t.id));
  const next = current.filter((id) => available.has(id));
  return next.length === current.length ? current : next;
}

export function projectsFor(projects: readonly string[], tags: readonly Tag[], filter: Filter) {
  const available = new Set(projects);
  const untagged = new Set(available);
  const counts = new Map<string, number>();
  const matches = new Set<string>();
  const selected = new Set(filter === 'untagged' ? [] : filter);
  for (const tag of tags) {
    const ids = new Set(tag.projects.filter((id) => available.has(id)));
    counts.set(tag.id, ids.size);
    for (const id of ids) {
      untagged.delete(id);
      if (selected.has(tag.id)) matches.add(id);
    }
  }
  return {
    counts,
    untagged: untagged.size,
    total: available.size,
    matches: filter === 'untagged' ? untagged : selected.size ? matches : available,
  };
}

export function emptyMessage(
  filter: Filter,
  result: ReturnType<typeof projectsFor>,
  status: 'ready' | 'pending' | 'failed',
) {
  if (status !== 'ready' || filter.length === 0 || result.matches.size) return null;
  return filter === 'untagged' && result.total > 0 ? 'All projects are tagged.' : 'No matching projects.';
}

// Readable rows supply candidate IDs; their authorized paths supply context,
// never implicit tags or candidates. A matching container keeps its descendants.
export function organizationMask(
  rows: readonly { id: string; path: readonly string[] }[],
  matches: ReadonlySet<string>,
  pins: ReadonlySet<string>,
) {
  const items = new Set(pins);
  for (const row of rows) {
    if (matches.has(row.id) || row.path.some((id) => matches.has(id) || pins.has(id))) {
      items.add(row.id);
      for (const id of row.path) items.add(id);
    }
  }
  return items;
}

export type BandKind = 'place' | 'session';
export const bandId = (parent: string, kind: BandKind) => `${parent}:${kind}`;
export const rowBand = (path: readonly string[], kind: BandKind) => bandId(path.at(-2) ?? '', kind);
