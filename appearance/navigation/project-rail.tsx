import { afterRowSheet } from './row-sheet.ts';
import { useChatSections, type SectionControls } from './sections.tsx';
import { Button, IconButton, Stack, Text } from '@earendil-works/elanor-react';
import { bool, PI_WORKSPACE, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import { CodingApp, Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import {
  ArrowDownwardIcon,
  ArrowUpwardIcon,
  KeepIcon,
  KeepOffIcon,
  KeyboardArrowDownIcon,
  FolderIcon,
  plugin,
  SheetFrame,
  PageConnection,
  homePath,
  navigate,
  useRegistry,
  slotOf,
  type SlotHandle,
  useHost,
  useMe,
  useMessages,
  usePageSlot,
  usePreHold,
  useSheet,
  useWorkspace,
} from '@earendil-works/pi-roam/v1/web';
import type { RailModel } from '@earendil-works/pi-roam/v1/web/coding';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useScope, WorkspaceControls } from './tag-filter.tsx';
import { ChatIcon } from './rail-icons.tsx';
import { canMove, projectView } from './order.ts';
import { ProjectPlacement } from './project-placement.tsx';
import { createPortal } from 'react-dom';
import { messages } from './messages.ts';
import { bandId } from './project-filter.ts';
import { type MenuAhead, mountMenuAhead } from './menu-ahead.ts';
import { COMMANDS } from './section-controller.ts';
import { HomeChats } from '../resume.tsx';
import { mountProjectOrder } from './native-project-order.ts';
import {
  moveSavedProject,
  orderedProjects,
  parseProjectOrder,
  setProjectPinned,
} from './project-order.ts';
import styles from './project-rail.module.css';

const ProjectOrder = plugin('son.appearance').pageSlot<readonly string[]>('project-order', {
  initial: [],
  stored: { version: 1, parse: parseProjectOrder, evict: 'last', sync: true },
});

const ProjectPins = plugin('son.appearance').pageSlot<readonly string[]>('project-pins', {
  initial: [],
  stored: { version: 1, parse: parseProjectOrder, evict: 'last', sync: true },
});

const RecentOpen = plugin('son.appearance').pageSlot<boolean>('recent-open', {
  initial: true,
  stored: { version: 1, schema: bool(), sync: true },
});

const ProjectsOpen = plugin('son.appearance').pageSlot<boolean>('projects-open', {
  initial: true,
  stored: { version: 1, schema: bool(), sync: true },
});

export type RailRegistration = {
  readonly root: WorkspaceId;
  readonly rail: HTMLElement;
  readonly pins: SlotHandle<readonly string[]>;
  readonly main: boolean;
  readonly announce: (message: { state: string; name: string }) => void;
  readonly chats: { current: SectionControls };
  readonly showOrder: () => void;
  readonly canOrganize: (id: string) => boolean;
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
  const [projectsOpen] = usePageSlot(ProjectsOpen, root);
  const [mount, setMount] = useState<ReturnType<typeof mountProjectOrder>>();
  const [notice, setNotice] = useState<{ state: string; name: string }>();
  useLayoutEffect(() => {
    if (notice) {
      const timer = setTimeout(() => setNotice(undefined), 2400);
      return () => clearTimeout(timer);
    }
  }, [notice]);
  const { open: openSheet, close: closeSheet, isOpen } = useSheet();
  const connected = useRegistry(PageConnection) === 'connected';
  const latest = useRef({ connected, rows: new Set<string>() });
  const [notSaved, setNotSaved] = useState(false);
  const pi = useWorkspace(model.rootPath.length === 1 ? PI_WORKSPACE : undefined, INFO);
  const main = model.rootPath.length === 1 && pi.kind === 'ready' && pi.held.data.info.workspace === root;
  const level = model.source.useLevel(root, model.rootPath);
  const native = level.kind === 'ready' ? model.level(level.value) : undefined;
  const ready = level.kind === 'ready' && level.value.present && level.value.children !== undefined;
  const facts = model.source.useFacts(root);
  const canStartRecent =
    main && connected && ready && facts.kind === 'ready' && facts.value.makes.includes(SessionWorkspace.name);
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
      native?.places.flatMap((row) => (row.kind === 'workspace' ? [row.workspace] : [])) ?? [],
    [native],
  );
  const sessionOrder = useMemo(
    () =>
      native?.sessions.flatMap((row) => (row.kind === 'workspace' ? [row.workspace] : [])) ?? [],
    [native],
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
  const scope = useScope(root, pins);
  const { order: sort, items, times, tags, active } = scope;
  const setProjects = (open: boolean) => setNotSaved(!slotOf(host, ProjectsOpen, root).set(open));
  const setRecent = (open: boolean) => setNotSaved(!slotOf(host, RecentOpen, root).set(open));
  const ordered = useMemo(
    () => projectView(ordinary, pins, sort, times, tags),
    [ordinary, pins, sort, times, tags],
  );
  const orderedIds = useMemo(() => ordered.map(({id}) => id), [ordered]);
  const { layouts, controls, elements, recentEmpty } = useChatSections(
    {
      root,
      records: scope.rows,
      sessions: native?.sessions,
      workspaces: orderedIds,
      pins,
      sort,
      items: main ? items : undefined,
    },
    { mount, opened: recentOpen, expand: () => setRecent(true), connected },
  );
  useLayoutEffect(() => {
    latest.current = { connected, rows: new Set(scope.rows.map((row) => row.workspace)) };
  }, [scope.rows, connected]);
  const filedWorkspaces = layouts.get(bandId(root, 'place'))?.zones.some((zone) => !!zone.id) ?? false;
  const movable = useMemo(() => {
    const pinned = ordered.filter((p) => pins.has(p.id)).length;
    return (id: string) =>
      (!filedWorkspaces || pins.has(id)) && (!main ||
      (canMove(sort, active, pins.has(id)) &&
        (pins.has(id) ? pinned : ordered.length - pinned) > 1));
  }, [main, ordered, pins, sort, active, filedWorkspaces]);
  const sameBand = (from: string, to: string) => movable(from) && pins.has(from) === pins.has(to);
  const pinOnly = main && (sort !== 'manual' || filedWorkspaces);
  const projects = pinOnly ? ordered.filter(({ id }) => pins.has(id)) : ordered;
  const canArrange = !scope.active && projects.some(({ id }) => movable(id));
  const { chats } = scope;
  useLayoutEffect(() => {
    if (main && chats !== undefined) slotOf(host, HomeChats).set(chats);
  }, [host, main, chats]);
  const preHold = usePreHold();
  const menuAhead: MenuAhead = {
    preHold,
    pathOf: (id) => scope.paths.get(id),
    rowsOf: (id) =>
      // Pin, Rename, Move, Share, Settings, Archive and Delete. A project also has New and Edit tags.
      (nativeProjects.some((project) => project.id === id) ? 9 : 7) +
      COMMANDS.filter((command) => controls.current.offers(id, command)).length,
  };
  const ahead = useRef(menuAhead);
  useLayoutEffect(() => {
    ahead.current = menuAhead;
  });
  const move = (from: string, to: string, after: boolean) => {
    if (!sameBand(from, to)) return;
    setNotSaved(
      !slotOf(host, ProjectOrder, root).set((saved) => moveSavedProject(nativeProjects, saved, from, to, after)),
    );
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
    const endAhead = mountMenuAhead(rail, () => ahead.current);
    return () => {
      endAhead();
      bridge.dispose();
      mounted.current = null;
    };
  }, [root]);
  useLayoutEffect(() => {
    mounted.current?.update(orderedIds, pins, {
      main,
      visible: main ? items : undefined,
      movable,
      pinnedLabel: t('pinned'),
      projectsLabel: t('projects'),
      recentLabel: t('recent'),
      emptyLabel: recentEmpty,
      recentOpen,
      toggleRecent: () => setRecent(!recentOpen),
      projectsOpen,
      toggleProjects: () => setProjects(!projectsOpen),
      ...(canStartRecent ? { startRecent: () => navigate(homePath(['~new', root], CodingApp)) } : {}),
      ready,
      placeOrder,
      sessionOrder,
      layouts,
    });
  }, [
    root, host, orderedIds, movable, pins, main, recentOpen, projectsOpen, canStartRecent, ready, placeOrder, sessionOrder, layouts, items, t, recentEmpty,
  ]);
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
      chats: controls,
      canOrganize: (id) => latest.current.connected && latest.current.rows.has(id),
      showOrder: () => {
        handoff?.disconnect();
        handoff = afterRowSheet(rail, 'project-order', () => openSheet(ORDER_SHEET));
      },
    });
    return () => {
      handoff?.disconnect();
      unregister();
    };
  }, [root, host, register, openSheet, main]);

  return (
    <>
      <span ref={anchor} hidden />
      {mount && elements}
      {mount && <ProjectPlacement model={model} anchor={anchor} paths={scope.paths} rows={native?.places ?? []} />}
      {main && mount && (
        <>
          {createPortal(<KeyboardArrowDownIcon />, mount.recentToggle)}
          {createPortal(<FolderIcon />, mount.projectsName)}
          {createPortal(<ChatIcon />, mount.recentName)}
          {createPortal(<KeyboardArrowDownIcon />, mount.projectsToggle)}
          {createPortal(
            <>
              <WorkspaceControls
                state={scope}
                heading={mount.projectsToggle}
                arrange={canArrange ? (ended) => openSheet(ORDER_SHEET, { ended }) : undefined}
              />
              <output data-pin-notice="">
                {notice && (
                  <span>
                    {notice.state} {notice.name}
                  </span>
                )}
              </output>
            </>,
            mount.projectsHeader,
          )}
        </>
      )}
      {isOpen(ORDER_SHEET) ? (
        <SheetFrame title={t('projectOrderTitle')} onClose={closeSheet}>
          <Stack align="stretch" gap="small" data-workspace-arrangement="">
            {!projects.length && !filedWorkspaces && <Text>No projects to arrange.</Text>}
            {filedWorkspaces && <Text>To arrange filed projects, use their row menus or drag within Projects.</Text>}
            {projects.map(({ id, name }, index) => {
              const prior = projects[index - 1],
                next = projects[index + 1];
              const pinned = pins.has(id);
              return (
                <div className={styles.orderRow} key={id}>
                  <Text>{name}</Text>
                  {!pinOnly && <IconButton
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
                  </IconButton>}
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
