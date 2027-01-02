import type { WorkspaceId } from '@earendil-works/pi-roam/v1';

export const TAG_BATCH_SIZE = 64;

// Pi contract parameters are scalar. Validate the whole vector before acquiring any references.
export function parseTargets(encoded: string): WorkspaceId[] | undefined {
  let ids: unknown;
  try {
    ids = JSON.parse(encoded);
  } catch {
    return;
  }
  if (!Array.isArray(ids) || !ids.length || ids.length > TAG_BATCH_SIZE || new Set(ids).size !== ids.length)
    return;
  if (ids.every((id): id is WorkspaceId => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(id)))
    return ids;
}

export function batches(ids: readonly WorkspaceId[]) {
  const ordered = [...ids].sort();
  const groups = [];
  for (let start = 0; start < ordered.length; start += TAG_BATCH_SIZE) {
    const targets = ordered.slice(start, start + TAG_BATCH_SIZE);
    groups.push({ targets, params: { projects: JSON.stringify(targets) } });
  }
  return groups;
}

type Snapshot = { revision: number; selected: readonly (readonly string[] | null)[] };
type Catalog = { revision: number; tags: readonly { id: string; label: string }[] };

export function joinMemberships(
  record: Catalog,
  groups: ReturnType<typeof batches>,
  snapshots: (Snapshot | undefined)[],
) {
  const index = new Map<string, WorkspaceId[]>();
  const views = record.tags.map((tag) => {
    const projects: WorkspaceId[] = [];
    index.set(tag.id, projects);
    return { ...tag, projects };
  });
  for (const [i, group] of groups.entries()) {
    const snapshot = snapshots[i];
    if (snapshot?.revision !== record.revision || snapshot.selected.length !== group.targets.length) return;
    for (const [j, project] of group.targets.entries()) {
      const ids = snapshot.selected[j];
      if (!ids) return;
      for (const id of ids) index.get(id)?.push(project);
    }
  }
  return { projects: groups.flatMap(({ targets }) => targets), views };
}

type Memberships = NonNullable<ReturnType<typeof joinMemberships>>;
/** The part of an answer about `ids`. A project it never covered is unknown, not untagged. */
export function limitTo({ projects, views }: Memberships, ids: readonly WorkspaceId[]): Memberships {
  const here = new Set(ids);
  return {
    projects: projects.filter((id) => here.has(id)),
    views: views.map((tag) => ({ ...tag, projects: tag.projects.filter((id) => here.has(id)) })),
  };
}
