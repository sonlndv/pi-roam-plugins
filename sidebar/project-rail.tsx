import { Button, IconButton, Stack, Text } from '@earendil-works/elanor-react';
import { bool, PI_WORKSPACE, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import {
  ArrowDownwardIcon,
  ArrowUpwardIcon,
  KeepIcon,
  KeepOffIcon,
  KeyboardArrowDownIcon,
  FolderIcon,
  ChatBubbleIcon,
  plugin,
  SheetFrame,
  slotOf,
  type SlotHandle,
  useHost,
  useMe,
  useMessages,
  usePageSlot,
  useSheet,
  useWorkspace,
} from '@earendil-works/pi-roam/v1/web';
import type { RailModel } from '@earendil-works/pi-roam/v1/web/coding';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useScope } from './tag-filter.tsx';
import { canMove, projectView, sortNames, type Sort } from './order.ts';
import { ProjectPlacement } from './project-placement.tsx';
import { ProjectMask } from './mask.ts';
import { createPortal } from 'react-dom';
import { messages } from './messages.ts';
import { mountProjectOrder } from './native-project-order.ts';
import {
  moveProject,
  orderedProjects,
  parseProjectOrder,
  pinnedFirst,
  setProjectPinned,
} from './project-order.ts';
import styles from './project-rail.module.css';

const ProjectOrder = plugin('son.sidebar').pageSlot<readonly string[]>('project-order', {
  initial: [],
  stored: { version: 1, parse: parseProjectOrder, evict: 'last' },
});

const ProjectPins = plugin('son.sidebar').pageSlot<readonly string[]>('project-pins', {
  initial: [],
  stored: { version: 1, parse: parseProjectOrder, evict: 'last' },
});

const RecentOpen = plugin('son.sidebar').pageSlot<boolean>('recent-open', {
  initial: true,
  stored: { version: 1, schema: bool() },
});

export type RailRegistration = {
  readonly root: WorkspaceId;
  readonly rail: HTMLElement;
  readonly pins: SlotHandle<readonly string[]>;
  readonly main: boolean;
  readonly announce: (message: { state: string; name: string }) => void;
  readonly showOrder: () => void;
};

const INFO = ['info'] as const;
const ORDER_SHEET = 'project-order';

type Props = {
  readonly root: WorkspaceId;
  readonly model: RailModel;
  readonly register: (rail: RailRegistration) => () => void;
};

export function ProjectRail(props: Props) {
  const me = useMe();
  return me?.kind === 'person' ? <PersonalProjectRail key={`${me.person}:${props.root}`} {...props} /> : null;
}

function PersonalProjectRail({ root, model, register }: Props) {
  const host = useHost();
  const { t } = useMessages(messages);
  const anchor = useRef<HTMLSpanElement>(null);
  const [projectOrder] = usePageSlot(ProjectOrder, root);
  const [projectPins] = usePageSlot(ProjectPins, root);
  const [recentOpen] = usePageSlot(RecentOpen, root);
  const [mount, setMount] = useState<ReturnType<typeof mountProjectOrder>>();
  const [notice, setNotice] = useState<{ state: string; name: string }>();
  useLayoutEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(undefined), 2400);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const { open: openSheet, close: closeSheet, isOpen } = useSheet();
  const [notSaved, setNotSaved] = useState(false);
  const pi = useWorkspace(model.rootPath.length === 1 ? PI_WORKSPACE : undefined, INFO);
  const main = model.rootPath.length === 1 && pi.kind === 'ready' && pi.held.data.info.workspace === root;
  const level = model.source.useLevel(root, model.rootPath);
  const native = level.kind === 'ready' ? model.level(level.value) : undefined;
  const ready = level.kind === 'ready' && level.value.present && level.value.children !== undefined;
  const nativeProjects = useMemo(
    () =>
      native?.places.flatMap((row) =>
        row.kind === 'workspace' && row.workspaceKind === Project.name && row.presence.kind === 'present'
          ? [{ id: row.workspace, name: row.name }]
          : [],
      ) ?? [],
    [native],
  );
  const placeOrder = useMemo(
    () =>
      main ? (native?.places.flatMap((row) => (row.kind === 'workspace' ? [row.workspace] : [])) ?? []) : [],
    [main, native],
  );
  const sessionOrder = useMemo(
    () =>
      main
        ? (native?.sessions.flatMap((row) => (row.kind === 'workspace' ? [row.workspace] : [])) ?? [])
        : [],
    [main, native],
  );
  const ordinary = useMemo(
    () => orderedProjects(nativeProjects, projectOrder),
    [nativeProjects, projectOrder],
  );
  // Ignore stale local pins after a move, archive or access change.
  const pins = useMemo(() => {
    const saved = new Set(projectPins);
    return new Set<string>(nativeProjects.filter((p) => saved.has(p.id)).map((p) => p.id));
  }, [projectPins, nativeProjects]);
  const scope = useScope(main, pins);
  const { sort, items, times } = scope;
  const ordered = useMemo(
    () => (main ? projectView(ordinary, pins, sort, times) : pinnedFirst(ordinary, projectPins)),
    [main, ordinary, pins, sort, times, projectPins],
  );
  const movable = useMemo(() => {
    const pinned = ordered.filter((p) => pins.has(p.id)).length;
    return (id: string) =>
      !main ||
      (canMove(sort, items !== undefined, pins.has(id)) &&
        (pins.has(id) ? pinned : ordered.length - pinned) > 1);
  }, [main, ordered, pins, sort, items]);
  const sameBand = (from: string, to: string) => movable(from) && pins.has(from) === pins.has(to);
  const projects = ordered.filter((p) => movable(p.id));
  // Project order belongs to the heading, not to the tag picker or a single project's More menu.
  const canArrange = !items && ordered.length > 1;
  useLayoutEffect(() => {
    if (!main || !mount) return;
    if (!canArrange) {
      if (isOpen(ORDER_SHEET)) closeSheet();
      return;
    }
    const button = mount.projectsToggle;
    const show = (event: Event) => {
      event.preventDefault();
      openSheet(ORDER_SHEET, { ended: () => button.focus({ preventScroll: true }) });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) show(event);
    };
    button.title = 'Project order: right-click or press Shift+F10';
    button.setAttribute('aria-keyshortcuts', 'Shift+F10');
    button.addEventListener('contextmenu', show);
    button.addEventListener('keydown', key);
    return () => {
      button.removeAttribute('title');
      button.removeAttribute('aria-keyshortcuts');
      button.removeEventListener('contextmenu', show);
      button.removeEventListener('keydown', key);
    };
  }, [main, mount, canArrange, isOpen, closeSheet, openSheet]);
  const move = (from: string, to: string, after: boolean) => {
    if (!sameBand(from, to)) return;
    const ids = ordinary.map(({ id }) => id);
    const next = moveProject(ids, from, to, after);
    if (next !== ids) setNotSaved(!slotOf(host, ProjectOrder, root).set(next));
  };
  const moveRef = useRef(move);
  useLayoutEffect(() => {
    moveRef.current = move;
  });
  const mounted = useRef<ReturnType<typeof mountProjectOrder>>(null);
  useLayoutEffect(() => {
    const rail = anchor.current?.closest<HTMLElement>('[data-coding-rail]');
    if (!rail) return;
    const bridge = mountProjectOrder(rail, root, (...args) => moveRef.current(...args));
    mounted.current = bridge;
    setMount(bridge);
    return () => {
      bridge.dispose();
      mounted.current = null;
    };
  }, [root]);
  useLayoutEffect(() => {
    mounted.current?.update(
      ordered.map(({ id }) => id),
      pins,
      main
        ? {
            movable,
            pinnedLabel: t('pinned'),
            projectsLabel: t('projects'),
            recentLabel: t('recent'),
            emptyLabel: t('recentEmpty'),
            recentOpen,
            toggleRecent: () => setNotSaved(!slotOf(host, RecentOpen, root).set((before) => !before)),
            ready,
            placeOrder,
            sessionOrder,
          }
        : undefined,
    );
  }, [root, host, ordered, movable, pins, main, recentOpen, ready, placeOrder, sessionOrder, t]);
  useLayoutEffect(() => {
    const rail = anchor.current?.closest<HTMLElement>('[data-coding-rail]');
    if (!rail) return;
    let handoff: MutationObserver | undefined;
    const unregister = register({
      root,
      rail,
      pins: slotOf(host, ProjectPins, root),
      main,
      announce: setNotice,
      showOrder: () => {
        const menu = rail.ownerDocument
          .querySelector('[data-coding-menu-sheet] [data-coding-action="son.sidebar.project-order"]')
          ?.closest('[data-coding-menu-sheet]');
        handoff?.disconnect();
        if (!menu) {
          openSheet(ORDER_SHEET);
          return;
        }
        // Pi closes the touch action's row sheet after the action returns, including any sheets above it.
        const drawer = rail.closest('[data-coding-drawer-kept]');
        const observer = new MutationObserver(() => {
          if (menu.isConnected) return;
          observer.disconnect();
          handoff = undefined;
          if (rail.isConnected && (!drawer || drawer.hasAttribute('data-coding-drawer')))
            openSheet(ORDER_SHEET);
        });
        handoff = observer;
        for (let parent = menu.parentElement; parent; parent = parent.parentElement) {
          observer.observe(parent, { childList: true });
        }
      },
    });
    return () => {
      handoff?.disconnect();
      unregister();
    };
  }, [root, host, register, openSheet, main]);

  return (
    <>
      <span ref={anchor} className={styles.anchor} hidden />
      {main && mount && (
        <>
          {createPortal(<KeyboardArrowDownIcon />, mount.recentToggle)}
          {createPortal(<FolderIcon />, mount.projectsName)}
          {createPortal(<ChatBubbleIcon />, mount.recentName)}
          {createPortal(<KeyboardArrowDownIcon />, mount.projectsToggle)}
          <ProjectMask anchor={anchor} items={items} />
          <ProjectPlacement model={model} anchor={anchor} paths={scope.paths} rows={native?.places ?? []} />
          {createPortal(
            <>
              {scope.picker}
              <output data-pin-notice="">
                {notice && (
                  <>
                    {notice.state}
                    <span> {notice.name}</span>
                  </>
                )}
              </output>
            </>,
            mount.projectsHeader,
          )}
        </>
      )}
      {isOpen(ORDER_SHEET) ? (
        <SheetFrame title={t('projectOrderTitle')} onClose={closeSheet}>
          <Stack align="stretch" gap="small">
            {main && (
              <Stack gap="small" align="stretch">
                {(Object.keys(sortNames) as Sort[]).map((mode) => (
                  <Button
                    key={mode}
                    hierarchy={mode === sort ? 'secondary' : 'tertiary'}
                    aria-pressed={mode === sort}
                    data-sort-option={mode}
                    onClick={() => {
                      scope.setSort(mode);
                      closeSheet();
                    }}
                  >
                    {sortNames[mode]}
                  </Button>
                ))}
              </Stack>
            )}
            {projects.map(({ id, name }, index) => {
              const prior = projects[index - 1],
                next = projects[index + 1];
              const pinned = pins.has(id);
              return (
                <div className={styles.orderRow} key={id}>
                  <Text>{name}</Text>
                  <IconButton
                    hierarchy="tertiary"
                    aria-label={t(pinned ? 'projectUnpinName' : 'projectPinName', name)}
                    aria-pressed={pinned}
                    onClick={() =>
                      setNotSaved(
                        !slotOf(host, ProjectPins, root).set((before) =>
                          setProjectPinned(before, id, !before.includes(id)),
                        ),
                      )
                    }
                  >
                    {pinned ? <KeepOffIcon /> : <KeepIcon />}
                  </IconButton>
                  <IconButton
                    hierarchy="tertiary"
                    aria-label={t('projectUp', name)}
                    title={t('moveUp')}
                    disabled={!prior || !sameBand(id, prior.id)}
                    onClick={() => prior && move(id, prior.id, false)}
                  >
                    <ArrowUpwardIcon />
                  </IconButton>
                  <IconButton
                    hierarchy="tertiary"
                    aria-label={t('projectDown', name)}
                    title={t('moveDown')}
                    disabled={!next || !sameBand(id, next.id)}
                    onClick={() => next && move(id, next.id, true)}
                  >
                    <ArrowDownwardIcon />
                  </IconButton>
                </div>
              );
            })}
            {!main && projectOrder.length > 0 ? (
              <Button
                hierarchy="secondary"
                onClick={() => setNotSaved(!slotOf(host, ProjectOrder, root).set([]))}
              >
                {t('resetProjectOrder')}
              </Button>
            ) : null}
          </Stack>
        </SheetFrame>
      ) : null}
      {notSaved ? <Text role="status">{t('notSaved')}</Text> : null}
    </>
  );
}
