import { closeRailDrawer } from './drawer.ts';
import { HomeRow } from './home.tsx';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { AddIcon, ArrowUpwardIcon, ArrowDownwardIcon, FolderIcon } from '@earendil-works/pi-roam/v1/web';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { type defineFacet, kindNameOf } from '@earendil-works/pi-roam/v1';
import { Button } from '@earendil-works/elanor-react';
import { useContext, useCallback } from 'react';
import { InboxIcon, KeepIcon, KeepOffIcon, namedContext, useMessages } from '@earendil-works/pi-roam/v1/web';
import {
  CodingRailActions,
  CodingRailRows,
  CodingRailSections,
  type RailRow,
} from '@earendil-works/pi-roam/v1/web/coding';
import { ProjectRail, type RailRegistration } from './project-rail.tsx';
import { messages } from './messages.ts';
import { setProjectPinned } from './project-order.ts';
import { sidebarPlugin } from './contract.ts';

// Pi Roam 1.10 supplies these same actions and the pending count to its compact Inbox icon.
const RailInbox = namedContext<
  | {
      readonly count: number | undefined;
      readonly open: () => void;
      readonly close: (() => void) | undefined;
      readonly narrow: boolean;
    }
  | undefined
>('pi.coding.rail-inbox', undefined);

function InboxAction() {
  const inbox = useContext(RailInbox);
  const { t, locale } = useMessages(messages);
  const mount = useCallback((button: HTMLButtonElement | null) => {
    const frame = button?.closest('[data-coding-sidebar],[data-coding-drawer-kept]');
    if (!frame) return;
    frame.setAttribute('data-son-inbox-action-present', '');
    return () => frame.removeAttribute('data-son-inbox-action-present');
  }, []);
  if (!inbox) return null;
  const count = inbox.count ?? 0;
  return (
    <Button
      ref={mount}
      data-son-inbox-action=""
      hierarchy="tertiary"
      iconStart={<InboxIcon />}
      aria-pressed={!!inbox.close}
      aria-current={inbox.close ? 'page' : undefined}
      onClick={(event) => {
        if (!inbox.close) return inbox.open();
        // Like Pi's RailFoot: leave the sheet's history entry before replacing Inbox.
        closeRailDrawer(event.currentTarget);
        inbox.close();
      }}
    >
      {t('inbox')}
      {count > 0 && <span data-son-inbox-count=""> {count.toLocaleString(locale)}</span>}
    </Button>
  );
}

function BoardIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
    >
      <rect x="2.5" y="3" width="15" height="14" rx="2" />
      <path d="M6.3 6.5V11m3.7-4.5v7m3.7-7V9" />
    </svg>
  );
}

export const registerNavigation: Parameters<typeof defineFacet>[0] = (_host, self) => {
  const rails = new Set<RailRegistration>();
  const register = (rail: RailRegistration) => {
    rails.add(rail);
    return () => {
      rails.delete(rail);
    };
  };
  const projectOf = (row: RailRow) => {
    if (row.kind !== 'workspace' || row.workspaceKind !== Project.name || row.presence.kind !== 'present')
      return;
    const parent = row.path.at(-2);
    const matches = [...rails].filter(({ root }) => root === parent);
    const rail = matches.find(({ rail }) => rail.getClientRects().length > 0) ?? matches[0];
    return rail && { rail, id: row.workspace };
  };
  const organized = (row: RailRow) => {
    if (row.kind !== 'workspace' || row.presence.kind !== 'present' ||
      (row.workspaceKind !== SessionWorkspace.name && row.workspaceKind !== Project.name)) return;
    const candidates = [...rails].filter((r) => r.canOrganize(row.workspace));
    const target = candidates.find((r) => r.rail.getClientRects().length) ?? candidates[0];
    if (!target) return;
    return { id: row.workspace, controls: target.chats.current };
  };
  const sectionActions = (
    [
      ['create-section', 'createSection', AddIcon],
      ['move-section', 'moveSection', FolderIcon],
      ['chat-up', 'moveUp', ArrowUpwardIcon],
      ['chat-down', 'moveDown', ArrowDownwardIcon],
    ] as const
  ).map(([key, label, icon], i) => ({
    id: sidebarPlugin.id(key),
    title: messages.message(label),
    order: 31 + i,
    icon,
    appliesTo: (row: RailRow) => {
      const c = organized(row);
      return !!c?.controls.offers(c.id, key);
    },
    run: async (row: RailRow) => {
      const c = organized(row);
      if (c?.controls.offers(c.id, key)) c.controls.run(c.id, key);
    },
  }));
  const board = kindNameOf('son.board.board');
  if (board) self.contribute(CodingRailRows, [{ kind: board, icon: BoardIcon }]);
  self.contribute(CodingRailSections, [
    {slot: 'header',part:sidebarPlugin.id('home-row'),order: 0,component:HomeRow},
    {
      slot: 'header',
      part: sidebarPlugin.id('inbox'),
      order: 3,
      component: ({ model }) =>
        model.sections.some((s) => s.part === 'son.sidebar.project-tools') ? null : <InboxAction />,
    },
    {
      slot: 'body',
      part: sidebarPlugin.id('project-tools'),
      order: 40,
      component: ({ model, root }) =>
        model.sections.some((s) => s.part === 'son.sidebar.project-tools') ? null : (
          <ProjectRail model={model} root={root} register={register} />
        ),
    },
  ]);
  self.contribute(CodingRailActions, [
    ...sectionActions,
    {
      id: sidebarPlugin.id('project-order'),
      title: messages.message('reorderProjects'),
      order: 77,
      appliesTo: (row: RailRow) => projectOf(row)?.rail.main === false,
      run: async (row: RailRow) => {
        const project = projectOf(row);
        if (!project) throw new Error('Open the Coding sidebar to arrange projects.');
        project.rail.showOrder();
      },
    },
    ...[true, false].map((pin) => ({
      id: sidebarPlugin.id(pin ? 'project-pin' : 'project-pinned'),
      title: messages.message(pin ? 'pinProject' : 'unpinProject'),
      icon: pin ? KeepIcon : KeepOffIcon,
      order: 2,
      appliesTo: (row: RailRow) => {
        const project = projectOf(row);
        return project !== undefined && project.rail.pins.read().includes(project.id) !== pin;
      },
      run: async (row: RailRow) => {
        const project = projectOf(row);
        if (!project) throw new Error('Open the Coding sidebar to pin this project.');
        if (!project.rail.pins.set((before) => setProjectPinned(before, project.id, pin))) {
          throw new Error('The pin changed here but could not be saved on this device.');
        }
        if (row.kind === 'workspace')
          project.rail.announce({ state: pin ? 'Pinned' : 'Unpinned', name: row.name });
      },
    })),
  ]);
};
