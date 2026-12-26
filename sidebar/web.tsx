import { chatGroups } from './chat-menu.tsx';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { defineFacet, Translations } from '@earendil-works/pi-roam/v1';
import { Button } from '@earendil-works/elanor-react';
import { useContext } from 'react';
import { InboxIcon, KeepIcon, KeepOffIcon, namedContext, useMessages } from '@earendil-works/pi-roam/v1/web';
import { CodingRailActions, CodingRailSections, type RailRow } from '@earendil-works/pi-roam/v1/web/coding';
import { ProjectRail, type RailRegistration } from './project-rail.tsx';
import { messages } from './messages.ts';
import { setProjectPinned } from './project-order.ts';
import { sidebarPlugin } from './plugin.ts';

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
  if (!inbox) return null;
  const count = inbox.count ?? 0;
  return (
    <Button
      data-son-inbox-action=""
      hierarchy="tertiary"
      iconStart={<InboxIcon />}
      aria-pressed={!!inbox.close}
      aria-current={inbox.close ? 'page' : undefined}
      onClick={inbox.close ?? inbox.open}
    >
      {t('inbox')}
      {count > 0 ? ` (${count.toLocaleString(locale)})` : null}
    </Button>
  );
}

export default defineFacet((_host, self) => {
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
  self.contribute(Translations, messages.translations);
  self.contribute(CodingRailSections, [
    {
      slot: 'header',
      part: sidebarPlugin.id('inbox'),
      order: 3,
      component: InboxAction,
    },
    {
      slot: 'body',
      part: sidebarPlugin.id('project-tools'),
      order: 40,
      component: ({ model, root }) => <ProjectRail model={model} root={root} register={register} />,
    },
  ]);
  self.contribute(CodingRailActions, [
    ...chatGroups,
    {
      id: sidebarPlugin.id('project-order'),
      title: messages.message('reorderProjects'),
      order: 77,
      appliesTo: (row: RailRow) => projectOf(row)?.rail.main === false,
      run: async (row: RailRow) => {
        const project = projectOf(row);
        if (!project) throw new Error('Open the Coding sidebar to reorder projects.');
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
});
