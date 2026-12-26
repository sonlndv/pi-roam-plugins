export const sortNames = {
  manual: 'Manual order',
  recent: 'Recently updated',
  alpha: 'Alphabetical',
} as const;
export type Sort = keyof typeof sortNames;

type ActivityRow = { workspace: string; activity?: { madeAt: number; touchedAt: number } };

// The host publishes creation time until the first input or answer. Use only
// admitted sessions with a known nearest project, even under a tag filter.
export function activityTimes(rows: readonly ActivityRow[], parents: ReadonlyMap<string, { id: string }>) {
  const times = new Map<string, number>();
  for (const { workspace, activity } of rows) {
    const project = parents.get(workspace)?.id;
    if (!project || !activity || activity.touchedAt <= activity.madeAt) continue;
    times.set(project, Math.max(times.get(project) ?? 0, activity.touchedAt));
  }
  return times;
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

// Stable sorts keep manual order for ties, including projects with no activity.
export function projectView<T extends { id: string; name: string }>(
  manual: readonly T[],
  pins: ReadonlySet<string>,
  sort: Sort,
  times?: ReadonlyMap<string, number>,
): T[] {
  const pinned = manual.filter((p) => pins.has(p.id));
  const rest = manual.filter((p) => !pins.has(p.id));
  if (sort === 'alpha') rest.sort((a, b) => collator.compare(a.name, b.name));
  if (sort === 'recent') rest.sort((a, b) => (times?.get(b.id) ?? 0) - (times?.get(a.id) ?? 0));
  return pinned.concat(rest);
}

export function canMove(sort: Sort, filtered: boolean, pinned: boolean) {
  return !filtered && (pinned || sort === 'manual');
}
