import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import { useAction, useHeld, useHeldEach } from '@earendil-works/pi-roam/v1/web';
import { useMemo } from 'react';
import { Catalog, ProjectTags } from './plugin.ts';
export type Item = { id: WorkspaceId; name: string };
export type Label = { id: string; label: string };
export type Library = { revision: number; views: (Label & { projects: WorkspaceId[] })[] };
const READ = ['current'] as const;
const changed = 'Wait for the latest tags and review before saving.';
const uncertain = 'Save not confirmed. Check the latest tags before trying again.';
function message(result: { kind: string; value?: string }) {
  return result.kind === 'done' ? (result.value ?? '') : uncertain;
}
// No per-person read returns project IDs. Join live project memberships with the
// catalog only at a common revision. Refusals and partial results are not empty.
export function useLibrary(projects: readonly WorkspaceId[]) {
  const catalog = useHeld(Catalog, {}, READ);
  const refs = useHeldEach(
    ProjectTags,
    projects.map((project) => ({ project })),
    READ,
  );
  const action = useAction();
  const record = catalog.kind === 'ready' ? catalog.held.data.current : undefined;
  // Manage tags never needs membership. A live project joining or leaving, or
  // a temporarily lagging revision, must not unmount a person's rename draft.
  const management = record && {
    revision: record.revision,
    views: record.tags.map((t) => ({ ...t, projects: [] })),
  };
  const data = useMemo(() => {
    const snapshots = refs.map((ref) => (ref.kind === 'ready' ? ref.held.data.current : undefined));
    if (
      !record ||
      snapshots.length !== projects.length ||
      snapshots.some((r) => r?.revision !== record.revision)
    )
      return;
    const index = new Map<string, WorkspaceId[]>();
    const views = record.tags.map((t) => {
      const ps: WorkspaceId[] = [];
      index.set(t.id, ps);
      return { ...t, projects: ps };
    });
    for (const [i, project] of projects.entries()) {
      for (const id of snapshots[i]?.selected ?? []) index.get(id)?.push(project);
    }
    return { revision: record.revision, views };
  }, [record, refs, projects]);
  const failed = [catalog, ...refs].some((h) => h.kind === 'failed' || h.kind === 'unavailable');
  async function save(next: Library) {
    if (!record || catalog.kind !== 'ready' || record.revision !== next.revision) return changed;
    const before = record.tags,
      after = next.views;
    const removed = before.find((t) => !after.some((a) => a.id === t.id));
    const updated = after.find((t) => !before.some((b) => b.id === t.id && b.label === t.label));
    if (!removed && !updated) return '';
    const id = removed?.id ?? before.find((t) => t.id === updated?.id)?.id ?? '';
    const result = await action.run((ctx) =>
      catalog.held.plain.edit(
        { id, revision: next.revision, label: updated?.label ?? '', remove: !!removed },
        ctx,
      ),
    );
    return message(result);
  }
  return { data, management, failed, save, busy: action.pending };
}

export function useProject(project: WorkspaceId) {
  const held = useHeld(ProjectTags, { project }, READ);
  const action = useAction();
  const now = held.kind === 'ready' ? held.held.data.current : undefined;
  const data = now && {
    revision: now.revision,
    views: now.tags.map((t) => ({ ...t, projects: now.selected.includes(t.id) ? [project] : [] })),
  };
  async function save(next: Library) {
    if (!now || held.kind !== 'ready' || now.revision !== next.revision) return changed;
    const wanted = next.views.filter((t) => t.projects.includes(project));
    const known = new Set(now.tags.map((t) => t.id));
    const selected = wanted.filter((t) => known.has(t.id)).map((t) => t.id);
    const create = wanted.filter((t) => !known.has(t.id)).map((t) => t.label);
    const result = await action.run((ctx) =>
      held.held.plain.save({ revision: next.revision, selected, create }, ctx),
    );
    return message(result);
  }
  return { data, save, busy: action.pending, kind: held.kind };
}
