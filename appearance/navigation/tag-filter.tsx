import { useWorkspaceMenu } from './workspace-menu.tsx';
import { RolePlaces, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';

import { plugin, useHeld, usePageSlot, useSheet } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLibrary } from './library.ts';
import styles from './tags.module.css';
import { choose, projectsFor, reconcile, emptyMessage, organizationMask, type Filter } from './project-filter.ts';
import { Editor } from './editor.tsx';
import { ProjectOrganizer } from './organize.tsx';
import { activityTimes, type Sort } from './order.ts';
const Mode = plugin('son.appearance').pageSlot<Sort>('sort', { initial: 'manual' });
const PLACES = { kind: '', containers: false, makes: '', activity: false };
const LIST = ['list'] as const;

const Active = plugin('son.appearance').pageSlot<Filter>('project-filter', { initial: [] });
export function useScope(root: WorkspaceId, pins: ReadonlySet<string>) {
  const [sort, setSort] = usePageSlot(Mode);
  const params = useMemo(() => ({ ...PLACES, under: root }), [root]);
  const places = useHeld(RolePlaces, params, LIST);
  // Every turn in any chat changes activity, and only this sort reads it. A second
  // hold leaves the list above in place, so changing the sort never empties the rail.
  const recent = useMemo(() => (sort === 'recent' ? { ...params, activity: true } : undefined), [params, sort]);
  const activity = useHeld(RolePlaces, recent, LIST);
  const touched = recent && activity.kind === 'ready' ? activity.held.data.list.rows : undefined;
  // Keep the order on screen until the activity arrives.
  const [order, setOrder] = useState(sort);
  if (order !== sort && !(recent && activity.kind === 'loading')) setOrder(sort);
  // Pi keeps the last list ready while the link is down.
  const rows = places.kind === 'ready' ? places.held.data.list.rows : undefined;
  const records = useMemo(() => (rows ?? []).filter((row) => row.workspace !== root &&
    (row.kind === Project.name || row.kind === SessionWorkspace.name)), [rows, root]);
  // Sessions still supply section membership and parent activity, never tag targets.
  const ids = useMemo(
    () => records.filter((row) => row.kind === Project.name).map((row) => row.workspace),
    [records],
  );
  const chats = rows && records.filter((row) => row.kind === SessionWorkspace.name && row.name).length;
  const [current, select] = usePageSlot(Active);
  const popup = useWorkspaceMenu();
  const requested = popup.open || current.length > 0 || order === 'tag' || sort === 'tag';
  const library = useLibrary(ids, requested);
  const { data, complete } = library;
  const filter = library.management ? reconcile(current, library.management.views) : current;
  useLayoutEffect(() => {
    if (filter !== current) select(filter);
  }, [filter, current, select]);
  const active = filter === 'untagged' || filter.length > 0;
  const result = useMemo(() => {
    const eligible = projectsFor(data?.projects ?? ids, data?.views ?? [], filter);
    const paths = new Map<string, WorkspaceId[]>();
    const parents = new Map<string, { id: WorkspaceId }>();
    const projectIds = new Set(ids);
    const tags = data && new Map<string, string[]>();
    for (const tag of data?.views ?? []) for (const id of tag.projects) {
      const labels = tags!.get(id) ?? [];
      labels.push(tag.label);
      tags!.set(id, labels);
    }
    const pathsForRows = records.map((row) => {
      const path = row.path.map((p) => p.workspace);
      const relative = path.slice(Math.max(0, path.indexOf(root)));
      paths.set(row.workspace, relative.slice(0, -1));
      if (row.kind === SessionWorkspace.name) {
        const parent = relative.slice(0, -1).findLast((id) => projectIds.has(id));
        if (parent) parents.set(row.workspace, { id: parent });
      }
      return { id: row.workspace, path: relative };
    });
    const items = active && rows && data ? organizationMask(pathsForRows, eligible.matches, pins) : undefined;
    return { parents, eligible, tags, paths, items, pending: !rows || !complete };
  }, [records, rows, root, data, complete, active, filter, ids, pins]);
  const { parents } = result;
  const times = useMemo(() => touched && activityTimes(touched, parents), [touched, parents]);
  const failed = library.failed || [places, activity].some((h) => h.kind === 'failed' || h.kind === 'unavailable');
  return {
    popup,
    library,
    rows: records,
    chats,
    active,
    filter,
    select,
    sort,
    order,
    times,
    setSort,
    failed,
    ...result,
  };
}
export function WorkspaceControls({
  state,
  heading,
  arrange,
}: {
  state: ReturnType<typeof useScope>;
  heading: HTMLButtonElement;
  arrange?: (ended: () => void) => void;
}) {
  const { library, active, filter, select, sort, pending, eligible, tags } = state;
  const { management } = library;
  const btn = useRef<HTMLButtonElement>(null);
  const { open, close, isOpen } = useSheet();
  const focusFilter = () =>
    requestAnimationFrame(() => requestAnimationFrame(() => btn.current?.focus({ preventScroll: true })));
  const selectByUser = (id: string) => {
    if (!id && !active) return;
    if (id && heading.getAttribute('aria-expanded') === 'false') heading.click();
    select(choose(filter, id));
  };
  const clear = () => {
    selectByUser('');
    focusFilter();
  };
  const choices = (management?.views ?? [])
    .map((t) => ({ id: t.id, label: t.label, count: !pending ? (eligible.counts.get(t.id) ?? 0) : undefined }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const summary = filter === 'untagged' ? 'Untagged' :
    choices.filter((tag) => filter.includes(tag.id)).map((tag) => tag.label).join(' or ');
  const empty = emptyMessage(filter, eligible, state.failed ? 'failed' : pending ? 'pending' : 'ready');
  const message = state.failed ? 'Couldn’t load project tags.'
    : pending && tags && active ? 'Updating matches. Only project folders are filtered.'
    : pending && !tags && (active || sort === 'tag') ? 'Loading matches…'
    : empty ? `${empty} Only project folders are filtered.`
    : active ? `${eligible.matches.size} direct ${eligible.matches.size === 1 ? 'match' : 'matches'}. Only project folders are filtered.`
    : null;
  return (
    <>
      <div className={styles.filter}>
        <ProjectOrganizer
          popup={state.popup}
          trigger={btn}
          heading={heading}
          sort={sort}
          setSort={state.setSort}
          arrange={arrange}
          tags={choices}
          filter={filter}
          total={pending ? undefined : eligible.total}
          untagged={!pending || state.failed || !eligible.total ? eligible.untagged : undefined}
          select={selectByUser}
          revision={management?.revision}
          manage={() => open('tags', { ended: focusFilter })}
        />
      </div>
      {message && (
        <div className={styles.note} role={state.failed ? 'alert' : 'status'}>
          {summary && <span className={styles.crop} title={summary}>{summary}</span>}
          <span>{message}</span>
          {active && (
            <button className={styles.clear} type="button" data-clear-tag="" aria-label={empty ? 'Show all, clear tag filter' : 'Clear tag filter'} onClick={clear}>
              {empty ? 'Show all' : 'Clear'}
            </button>
          )}
        </div>
      )}
      {isOpen('tags') && library.management && (
        <Editor library={library.management} save={library.save} busy={library.busy} close={close} />
      )}
    </>
  );
}
