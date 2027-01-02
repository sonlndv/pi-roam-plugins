import { sortNames } from './order.ts';
import { type SectionScope } from './section-rows.ts';
import { customized, defaults, viewFor } from './section-plan.ts';
import { SectionDialog } from './section-dialog.tsx';
import { ChatIcon, SlidersIcon } from './rail-icons.tsx';

import {
  useMessages,
  KeyboardArrowDownIcon,
  MoreHorizIcon,
  AddIcon,
  CheckIcon,
  ArrowDownwardIcon,
  ArrowUpwardIcon,
  FolderIcon,
  ChevronRightIcon,
  ArrowBackIcon,
  CloseIcon,
  DeleteIcon,
  EditIcon,
  RestartAltIcon,
} from '@earendil-works/pi-roam/v1/web';

import { memo, type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';

import styles from './sections.module.css';
import { messages } from '../plugin.ts';

import { useSectionController, type Presentation } from './section-controller.ts';
export type { SectionControls } from './section-controller.ts';
type Controller = ReturnType<typeof useSectionController>;
function SectionContent({ menu, commands }: Pick<Controller, 'menu' | 'commands'>) {
  const { panel, selected, active, groups, view, rows, loaded, unavailable, pending } = menu;
  // Opened before the sections arrived: the row that says so keeps its place.
  const [early] = useState(!loaded);
  const { open, close, choose, editor, remove, reorder, transfer, visibleRow, admitted, position, groupOf } =
    commands;
  function option(
    id: string,
    text: string,
    fn: () => void,
    icon?: ReactNode,
    sub = false,
    checked?: boolean,
    danger = false,
  ) {
    return (
      <button
        key={id}
        type="button"
        data-section-command={id}
        aria-pressed={checked}
        data-danger={danger || undefined}
        disabled={pending || !loaded || ((id === 'manage' || id === 'manual') && !groups.length)}
        onClick={fn}
      >
        {icon ?? <span aria-hidden="true">{checked && <CheckIcon />}</span>}
        <span>{text}</span>
        {sub ? (
          <ChevronRightIcon />
        ) : checked && icon ? (
          <span aria-hidden="true">
            <CheckIcon />
          </span>
        ) : null}
      </button>
    );
  }
  const back = () => option('back', 'Back', () => open({ kind: 'list' }), <ArrowBackIcon />);
  // Sections still on their way keep the room for the order only they allow.
  const manual = groups.length > 0 || (early && panel?.kind === 'list');
  const sorts = [
    ...(manual ? [['manual', sortNames.manual, view.sort === 'manual' && groups.length > 0] as const] : []),
    ['recent', sortNames.recent, view.sort === 'recent' || (!groups.length && view.sort === 'manual')],
    ['name', sortNames.alpha, view.sort === 'name'],
  ] as const;
  const filters = [
    ['all', 'All chats'],
    ['unread', 'Unread'],
  ] as const;
  const viewOptions = () => (
    <>
      <div role="group" aria-label="Sort by">
        <p className={styles.label} aria-hidden="true">
          Sort by
        </p>
        {sorts.map(([sort, text, on]) => option(sort, text, () => choose({ ...view, sort }), null, false, on))}
      </div>
      <div role="group" aria-label="Filter by">
        <p className={styles.label} aria-hidden="true">
          Filter by
        </p>
        {filters.map(([filter, text]) =>
          option(filter, text, () => choose({ ...view, filter }), null, false, view.filter === filter),
        )}
      </div>
      {active && option('reset', 'Reset chat view', () => choose(defaults), <RestartAltIcon />)}
    </>
  );
  if (!panel) return null;
  if (unavailable) return <p>Sections unavailable. Reopen the page to retry.</p>;
  if (!loaded && panel.kind !== 'list') return <p>Loading sections…</p>;
  if ('chat' in panel && panel.chat && !admitted(panel.chat))
    return <p role="alert">That row is no longer available.</p>;
  switch (panel.kind) {
    case 'list':
      return (
        <>
          {viewOptions()}
          <hr />
          {groups.length > 0
            ? option('manage', 'Organize sections', () => open({ kind: 'manage' }), <FolderIcon />, true)
            : early && option('manage', loaded ? 'No sections yet' : 'Loading sections…', () => {}, <FolderIcon />)}
          {option('new', 'New section', () => open({ kind: 'new' }), <AddIcon />)}
        </>
      );
    case 'manage':
      return (
        <>
          {back()}
          {groups.map((g) =>
            option(g.id, g.name, () => open({ kind: 'group', group: g.id }), <FolderIcon />, true),
          )}
        </>
      );
    case 'destination': {
      const { chat } = panel;
      const sourcePosition = position(chat);
      const destination = (group: string, label: string) =>
        sourcePosition.layout?.zones.find((z) => z.id === group)?.manual &&
        option(group || 'loose', label, () => open({ kind: 'position', chat, group }), <FolderIcon />, true);
      return (
        <>
          {option('back', 'Back', () => open({ kind: 'move', chat }), <ArrowBackIcon />)}
          {destination('', sourcePosition.rootChat ? 'Recent chats' : 'Outside sections')}
          {groups.map((g) => destination(g.id, g.name))}
        </>
      );
    }
    case 'position': {
      const { chat, group } = panel;
      const sourcePosition = position(chat);
      const zone = sourcePosition.layout?.zones.find((z) => z.id === group);
      if (!sourcePosition.zone?.manual || !zone?.manual)
        return <p>Position unavailable. Reset the view and try again.</p>;
      const names = new Map(rows.map((row) => [row.id, row.name]));
      return (
        <>
          {option(
            'back',
            selected?.name ?? (sourcePosition.rootChat ? 'Recent chats' : 'Outside sections'),
            () => open({ kind: 'destination', chat }),
            <ArrowBackIcon />,
          )}
          <hr />
          {(zone?.ids ?? [])
            .filter((id) => id !== chat && admitted(id))
            .map((id) => option('before-' + id, `Before ${names.get(id)}`, () => transfer(chat, group, id)))}
          {option('end', 'At end', () => transfer(chat, group, null))}
        </>
      );
    }
    case 'move': {
      const chat = panel.chat,
        from = groupOf(chat);
      if (!visibleRow(chat)) {
        return (
          <>
            <p>This chat is not visible in the list. {from && `Its saved section is ${from.name}.`}</p>
            {from &&
              option('loose', 'Remove from section', () => transfer(chat, '', null), <CloseIcon />)}
            {option('cancel', 'Cancel', close)}
          </>
        );
      }
      return (
        <>
          {groups.map((g) =>
            option(
              g.id,
              g.name,
              () => (from === g ? close() : transfer(chat, g.id, null)),
              <FolderIcon />,
              false,
              from === g,
            ),
          )}
          {from && option('loose', 'Remove from section', () => transfer(chat, '', null), <CloseIcon />)}
          <hr />
          {position(chat).zone?.manual &&
            option(
              'position',
              'Choose position…',
              () => open({ kind: 'destination', chat }),
              <ArrowDownwardIcon />,
              true,
            )}
          {option('new', 'New section', () => open({ kind: 'new', chat }), <AddIcon />)}
        </>
      );
    }
    case 'group':
      return selected ? (
        <>
          {!panel.nested && (
            <>
              {viewOptions()}
              <hr />
            </>
          )}
          {option(
            'rename',
            'Rename section',
            () => open({ kind: 'rename', group: selected.id }),
            <EditIcon />,
          )}
          {groups.indexOf(selected) > 0 && option('up', 'Move up', () => reorder(-1), <ArrowUpwardIcon />)}
          {groups.indexOf(selected) < groups.length - 1 &&
            option('down', 'Move down', () => reorder(1), <ArrowDownwardIcon />)}
          <hr />
          {option(
            'remove',
            'Remove section',
            () => open({ kind: 'remove', group: selected.id }),
            <DeleteIcon />,
            false,
            undefined,
            true,
          )}
        </>
      ) : (
        <p>Section unavailable.</p>
      );
    case 'remove':
      return selected ? (
        <>
          <p>
            Remove “<bdi>{selected.name}</bdi>” everywhere?{' '}
            <span className={styles.kept}>Chats and projects stay.</span>
          </p>
          <footer>
            {option('cancel', 'Cancel', close)}
            {option('confirm', 'Remove', remove, undefined, false, undefined, true)}
          </footer>
        </>
      ) : (
        <p>Section unavailable.</p>
      );
    case 'new':
    case 'rename':
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            editor(String(new FormData(e.currentTarget).get('name')));
          }}
        >
          <label>
            {selected ? 'Rename section in all your sidebar lists' : 'New section'}
            <input
              data-chat-name=""
              name="name"
              maxLength={64}
              required
              defaultValue={selected?.name ?? ''}
              autoComplete="off"
            />
          </label>
          <footer>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button data-section-command="save" disabled={pending}>
              {selected ? 'Rename' : 'Create'}
            </button>
          </footer>
        </form>
      );
  }
}

type PanelProps = Pick<Controller, 'menu' | 'commands'> & { anchor: Controller['rail']['anchor'] };
// A save reaches the live book before its answer closes the panel. Until then keep what the person acted on.
const SectionPanel = memo(
  function SectionPanel({ menu, commands, anchor }: PanelProps) {
    const { panel, selected, source, error } = menu;
    if (!panel) return null;
    return createPortal(
      <SectionDialog
        anchor={anchor.current}
        step={panel.kind}
        loaded={menu.loaded}
        close={commands.close}
        source={source}
        Icon={selected && !source ? FolderIcon : ChatIcon}
        title={source ?? selected?.name ?? 'Recent chats'}
      >
        <SectionContent menu={menu} commands={commands} />
        {error && <p role="alert">{error}</p>}
      </SectionDialog>,
      document.body,
    );
  },
  (before, after) => before.menu.pending && after.menu.pending,
);

export function useChatSections(scope: SectionScope, presentation: Presentation) {
  const { mount } = presentation;

  const { menu, commands, rail } = useSectionController(scope, presentation);
  const { panel, groups } = menu;
  const { open } = commands;
  const { material, button, anchor, status, failure, toggleFold, controls, views } = rail;
  const { t } = useMessages(messages);
  const recent = viewFor(views, '');
  const active = customized(recent);
  const emptyLabel = (filter: string) => (filter === 'unread' ? t('unreadEmpty') : t('recentEmpty'));
  const elements = mount ? (
    <>
      {createPortal(
        <button
          type="button"
          data-chat-organizer=""
          className={styles.organizer}
          data-view-active={active || undefined}
          ref={button}
          aria-haspopup="dialog"
          aria-label="Organize Recent chats"
          title={active ? 'Organize Recent chats · Reset chat view for manual order' : 'Organize Recent chats'}
          onClick={({ currentTarget }) => open({ kind: 'list' }, () => currentTarget)}
        >
          <SlidersIcon />
        </button>,
        mount.recentActions,
      )}
      {status &&
        createPortal(
          <output className={failure ? styles.notice : styles.announce}>{status}</output>,
          mount.recentHeader,
        )}
      {[...material.headers].map(([key, { group, element, folded, filtered, rootChat }]) => {
        const g = groups.find((g) => g.id === group)!;
        const view = rootChat ? viewFor(views, group) : defaults;
        return createPortal(
          <>
            <h3>
              <button
                type="button"
                aria-expanded={!folded}
                data-section-grip={rootChat && groups.length > 1 ? '' : undefined}
                title={g.name}
                disabled={filtered}
                onClick={() => toggleFold(key)}
              >
                <KeyboardArrowDownIcon />
                <span>{g.name}</span>
              </button>
            </h3>
            <button
              type="button"
              data-view-active={customized(view) || undefined}
              aria-label={'Organize ' + g.name}
              aria-haspopup="dialog"
              onClick={({ currentTarget }) =>
                open({ kind: 'group', group: g.id, nested: !rootChat }, () => currentTarget)
              }
            >
              <MoreHorizIcon />
            </button>
            {rootChat && !folded && <p>{emptyLabel(view.filter)}</p>}
          </>,
          element,
          key,
        );
      })}
      {panel && <SectionPanel menu={menu} commands={commands} anchor={anchor} />}
    </>
  ) : null;
  return { elements, layouts: material.layouts, controls, recentEmpty: emptyLabel(recent.filter) };
}
