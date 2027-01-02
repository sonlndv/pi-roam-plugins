import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import { PageConnection, useAction, useHeld, useHeldEach, useRegistry } from '@earendil-works/pi-roam/v1/web';
import { useMemo, useState } from 'react';
import { batches, joinMemberships, limitTo } from './tag-batches.ts';
import { Catalog, ProjectTags, TagMemberships } from './contract.ts';
export type Item = { id: WorkspaceId; name: string };
type Label = { id: string; label: string };
export type Library = { revision: number; views: (Label & { projects: WorkspaceId[] })[] };
const READ = ['current'] as const;
const offline = 'Not saved. Reconnect and try again.';
const changed = 'Wait for the latest tags and review before saving.';
const uncertain = 'Save not confirmed. Check the latest tags before trying again.';
function message(result: { kind: string; value?: string }) {
  return result.kind === 'done' ? (result.value ?? '') : uncertain;
}
export function useLibrary(projects: readonly WorkspaceId[], requested: boolean) {
  const catalog = useHeld(Catalog, {}, READ);
  const groups = useMemo(() => (requested ? batches(projects) : []), [projects, requested]);
  const refs = useHeldEach(
    TagMemberships,
    groups.map((group) => group.params),
    READ,
  );
  const action = useAction();
  const connected = useRegistry(PageConnection) === 'connected';
  const record = catalog.kind === 'ready' ? catalog.held.data.current : undefined;
  // Manage tags never needs membership. A live project joining or leaving, or
  // a temporarily lagging revision, must not unmount a person's rename draft.
  const management = record && {
    revision: record.revision,
    views: record.tags.map((t) => ({ ...t, projects: [] })),
  };
  const current = useMemo(() => {
    if (!requested || !record) return;
    return joinMemberships(
      record,
      groups,
      refs.map((ref) => (ref.kind === 'ready' ? ref.held.data.current : undefined)),
    );
  }, [requested, record, groups, refs]);
  const failed =
    [catalog, ...refs].some((h) => h.kind === 'failed' || h.kind === 'unavailable') ||
    refs.some((h) => h.kind === 'ready' && h.held.data.current.selected.includes(null));
  // While a batch or a revision loads, keep the last complete answer for the projects still here.
  const [last, setLast] = useState(current);
  const next = failed || !requested || !record ? undefined : (current ?? last);
  if (next !== last) setLast(next);
  const data = useMemo(() => next && limitTo(next, projects), [next, projects]);
  async function save(next: Library) {
    if (!connected) return offline;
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
  return { data, complete: !!current, management, failed, save, busy: action.pending };
}

export function useProject(project: WorkspaceId) {
  const held = useHeld(ProjectTags, { project }, READ);
  const action = useAction();
  const connected = useRegistry(PageConnection) === 'connected';
  const now = held.kind === 'ready' ? held.held.data.current : undefined;
  const data = now && {
    revision: now.revision,
    views: now.tags.map((t) => ({ ...t, projects: now.selected.includes(t.id) ? [project] : [] })),
  };
  async function save(next: Library) {
    if (!connected) return offline;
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
  return { data, save, busy: action.pending, kind: held.kind, connected };
}
