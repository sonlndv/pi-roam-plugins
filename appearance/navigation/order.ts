/** The words for an order, the same for projects and chats. */
export const sortNames = {
  manual: 'Manual order',
  recent: 'Recently updated',
  alpha: 'Name',
  tag: 'First tag',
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
  tags?: ReadonlyMap<string, readonly string[]>,
): T[] {
  const pinned = manual.filter((p) => pins.has(p.id));
  const rest = manual.filter((p) => !pins.has(p.id));
  if (sort === 'alpha') rest.sort((a, b) => collator.compare(a.name, b.name));
  if (sort === 'tag' && tags) {
    // The comparator may revisit the same project many times. Scan its labels only once.
    const tagged = rest.map((project) => ({ project, label: firstTag(tags.get(project.id)) }));
    tagged.sort(compareTagged);
    return pinned.concat(tagged.map(({ project }) => project));
  }
  if (sort === 'recent') rest.sort((a, b) => (times?.get(b.id) ?? 0) - (times?.get(a.id) ?? 0));
  return pinned.concat(rest);
}

export function canMove(sort: Sort, filtered: boolean, pinned: boolean) {
  return !filtered && (pinned || sort === 'manual');
}

function firstTag(labels: readonly string[] | undefined) {
  return labels?.reduce<string | undefined>((first, label) =>
    first === undefined || collator.compare(label, first) < 0 ? label : first, undefined);
}

type TaggedProject = { project: { name: string }; label: string | undefined };

function compareTagged(a: TaggedProject, b: TaggedProject) {
  const { label: left } = a;
  const { label: right } = b;
  const tag =
    left === undefined
      ? Number(right !== undefined)
      : right === undefined
        ? -1
        : collator.compare(left, right);
  return tag || collator.compare(a.project.name, b.project.name);
}
