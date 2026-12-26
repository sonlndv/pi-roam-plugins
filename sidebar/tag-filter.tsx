import { Button } from '@earendil-works/elanor-react';
import { PI_WORKSPACE, RolePlaces, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';

import { plugin, useHeld, usePageSlot, useSheet } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
export type Scope = {
  paths: ReadonlyMap<string, readonly WorkspaceId[]>;
  picker: ReactNode;
  setSort: (mode: Sort) => void;
  sort: Sort;
  times?: ReadonlyMap<string, number> | undefined;
  items: ReadonlySet<string> | undefined;
  pending: boolean;
};
import { useLibrary } from './library.ts';
import styles from './tags.module.css';
import { choose, projectsFor, reconcile, emptyMessage, type Filter } from './project-filter.ts';
import { Editor } from './editor.tsx';
import { Organize } from './organize.tsx';
import { activityTimes, type Sort } from './order.ts';
const Mode = plugin('son.sidebar').pageSlot<Sort>('sort', { initial: 'manual' });
const PLACES = { under: PI_WORKSPACE, kind: '', containers: false, makes: '', activity: true };
const LIST = ['list'] as const;

const Active = plugin('son.sidebar').pageSlot<Filter>('active', { initial: [] });
function useTags(main: boolean, pins: ReadonlySet<string>) {
  const places = useHeld(RolePlaces, main ? PLACES : undefined, LIST);
  const rows = places.kind === 'ready' ? places.held.data.list.rows : undefined;
  const projects = useMemo(
    () => rows?.filter((row) => row.kind === Project.name).map((row) => row.workspace) ?? [],
    [rows],
  );
  const [current, select] = usePageSlot(Active);
  const library = useLibrary(projects);
  const { data } = library;
  const filter = data ? reconcile(current, data.views) : current;
  useLayoutEffect(() => {
    if (filter !== current) select(filter);
  }, [filter, current, select]);
  const active = filter === 'untagged' || filter.length > 0;
  const [sort, setSort] = usePageSlot(Mode);

  const result = useMemo(() => {
    const eligible = projectsFor(projects, data?.views ?? [], filter);
    // Pins are an independent band; never inflate tag counts or untagged completion.
    const items = new Set(pins);
    const paths = new Map<string, WorkspaceId[]>();
    const parents = new Map<string, { id: WorkspaceId }>();
    const byId = new Map(rows?.map((p) => [p.workspace, p]));
    let pending = !rows || !data;
    for (const row of rows ?? []) {
      if (row.kind !== Project.name && row.kind !== SessionWorkspace.name) continue;
      const session = row.kind === SessionWorkspace.name;
      if (!session)
        paths.set(
          row.workspace,
          row.path.map((p) => p.workspace).filter((id) => id !== row.workspace),
        );
      const parent = session
        ? row.path.findLast((s) => !byId.has(s.workspace) || byId.get(s.workspace)?.kind === Project.name)
        : undefined;
      if (parent && !byId.has(parent.workspace)) {
        pending = true;
        continue;
      }
      if (parent) parents.set(row.workspace, { id: parent.workspace });
      const project = parent?.workspace ?? row.workspace;
      if (!active || !(pins.has(project) || (data && eligible.matches.has(project)))) continue;
      // Include authorized ancestor paths, not the unrelated contents of a context-only parent.
      for (const part of row.path) items.add(part.workspace);
    }
    const times = sort === 'recent' ? activityTimes(rows ?? [], parents) : undefined;
    return { times, eligible, scope: { paths, items: active ? items : undefined, pending } };
  }, [rows, data, active, filter, sort, projects, pins]);
  const failed = library.failed || places.kind === 'failed' || places.kind === 'unavailable';
  return {
    library,
    active,
    filter,
    select,
    sort,
    setSort,
    failed,
    ready: !!rows && !!data && !result.scope.pending,
    ...result,
  };
}
function TagFilter({ state }: { state: ReturnType<typeof useTags> }) {
  const { library, active, filter, select, sort, scope, eligible } = state;
  const { data } = library;
  const btn = useRef<HTMLButtonElement>(null);
  const { open, close, isOpen } = useSheet();
  const focusFilter = () =>
    requestAnimationFrame(() => requestAnimationFrame(() => btn.current?.focus({ preventScroll: true })));
  const clear = () => {
    select([]);
    focusFilter();
  };
  const choices = (data?.views ?? [])
    .map((t) => ({ id: t.id, label: t.label, count: eligible.counts.get(t.id) ?? 0 }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const empty = emptyMessage(filter, eligible, state.failed ? 'failed' : scope.pending ? 'pending' : 'ready');
  return (
    <>
      <div className={styles.filter} data-filtering={active ? 'yes' : 'no'}>
        <Organize
          trigger={btn}
          sort={sort}
          tags={choices}
          filter={filter}
          total={state.ready ? eligible.total : undefined}
          untagged={state.ready ? eligible.untagged : 0}
          select={(id) => select(choose(filter, id))}
          revision={data?.revision}
          manage={() => open('tags', { ended: focusFilter })}
        />
      </div>
      {state.failed ? (
        <div className={styles.note} role="alert">
          Couldn’t load projects.{' '}
          {active && (
            <Button hierarchy="tertiary" onClick={clear}>
              Clear
            </Button>
          )}
        </div>
      ) : scope.pending ? (
        <div className={styles.note} aria-live="polite">
          Loading matches…
        </div>
      ) : (
        empty && (
          <div className={styles.note} aria-live="polite">
            {empty}
            <Button data-show-all="" hierarchy="tertiary" onClick={clear}>
              Show all projects
            </Button>
          </div>
        )
      )}
      {isOpen('tags') && library.management && (
        <Editor library={library.management} save={library.save} busy={library.busy} close={close} />
      )}
    </>
  );
}

export function useScope(main: boolean, pins: ReadonlySet<string>): Scope {
  const state = useTags(main, pins);
  return {
    ...state.scope,
    sort: main ? state.sort : 'manual',
    times: state.times,
    picker: <TagFilter state={state} />,
    setSort: state.setSort,
  };
}
