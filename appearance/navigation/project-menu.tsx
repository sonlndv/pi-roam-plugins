import { moveMenuFocus } from './menu-focus.ts';
import { IconButton } from '@earendil-works/elanor-react';
import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import { CodingApp, messages } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import {
  ActionRow,
  AddIcon,
  AddThing,
  ArchiveIcon,
  ConfirmSheet,
  DeleteIcon,
  EditIcon,
  ErrorLine,
  FolderIcon,
  homePath,
  ManageDialog,
  MoreHorizIcon,
  MoveDialog,
  MoveUpIcon,
  navigate,
  PersonAddIcon,
  Popover,
  RowList,
  RowSheet,
  SettingsIcon,
  UnarchiveIcon,
  useAction,
  useMessages,
  useMessageText,
  useNarrowViewport,
  usePopup,
  VisibilityIcon,
  VisibilityOffIcon,
} from '@earendil-works/pi-roam/v1/web';
import type { RailModel, RailRow, RowMenu } from '@earendil-works/pi-roam/v1/web/coding';
import { createContext, memo, use, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { ProjectRename } from './project-rename.tsx';
import { ProjectEditor } from './editor.tsx';
import { type Item, useProject } from './library.ts';
import { SellIcon } from './sell.tsx';
import styles from './tags.module.css';

type Entry = Extract<RowMenu, { kind: 'ready' }>['items'][number];
type Dialog = Extract<Entry, { kind: 'dialog' }>['dialog'];
const icons = {
  new: AddIcon,
  settings: SettingsIcon,
  rename: EditIcon,
  share: PersonAddIcon,
  move: MoveUpIcon,
  archive: ArchiveIcon,
  remove: DeleteIcon,
  restore: UnarchiveIcon,
  hide: VisibilityOffIcon,
  show: VisibilityIcon,
};
const primary = [
  'pi.coding.new',
  'son.appearance.project-pin',
  'son.appearance.project-pinned',
  'pi.coding.rename',
  'son.appearance.create-section',
  'son.appearance.move-section',
  'son.appearance.chat-up',
  'son.appearance.chat-down',
];
const start = new Map([
  [SessionWorkspace.name, (place: WorkspaceId) => navigate(homePath(['~new', place], CodingApp))],
]);
type TagEditorProps = { item: Item; back: () => void };
function EditTags({ item, back }: TagEditorProps) {
  const { data, kind, save, busy, connected } = useProject(item.id);
  if (!data)
    return (
      <output className={styles.info}>{kind === 'loading' ? 'Loading tags…' : 'Project unavailable.'}</output>
    );
  return (
    <ProjectEditor library={data} item={item} busy={busy} connected={connected} save={save} back={back} />
  );
}

// Only use the current menu's dialog: demotion or disappearance withdraws it.
function Destination({
  dialog: d,
  original,
  close,
}: {
  dialog: Dialog;
  original: HTMLButtonElement;
  close: () => void;
}) {
  const { t } = useMessages(messages);
  switch (d.kind) {
    case 'rename':
      return <ProjectRename original={original} name={d.name} rename={d.rename} close={close} />;
    case 'new':
      return <AddThing instead={start} onAdded={close} onClose={close} opens workspace={d.workspace} />;
    case 'share':
      return <ManageDialog onClose={close} thing={d.thing} workspace={d.workspace} />;
    case 'move-workspace':
      return (
        <MoveDialog
          kind={d.workspaceKind}
          moving="workspace"
          onClose={close}
          parent={d.parent}
          workspace={d.workspace}
        />
      );
    case 'remove':
      return (
        <ConfirmSheet
          act={t('removeHere')}
          data={{ 'data-coding-confirm': '' }}
          onClose={close}
          onConfirm={d.remove}
          title={t('removeTitle', d.name)}
          text={d.removing === 'workspace' ? t('removeWorkspace') : t('removeThing')}
        />
      );
    case 'move-thing':
      return null;
  }
}
// A chosen action changes the items before the menu closes, and a closing menu holds none.
// Keep what the person chose from until the fade ends.
const Shown = memo(
  function Shown({ children }: { children: ReactNode; kept: boolean }) {
    return children;
  },
  (_, { kept }) => kept,
);
// Pin and section items read the rail's state when the menu renders, not through props.
export const OpenMenus = createContext({});

// Pi keeps a row's object until that row changes, so a change elsewhere stops here.
export const ProjectMenu = memo(function ProjectMenu({
  row,
  model,
  original,
}: {
  row: RailRow;
  model: RailModel;
  original: HTMLButtonElement;
}) {
  const popup = usePopup();
  const narrow = useNarrowViewport();
  const [panel, setPanel] = useState<'main' | 'edit'>('main');
  const [dialog, setDialog] = useState<string>();
  const [sheet, setSheet] = useState(false);
  const asked = useRef<string | undefined>(undefined);
  const renameBase = useRef('');
  const showing = sheet || popup.open;
  const hold = showing || !!dialog;
  if (hold) use(OpenMenus);
  const menus = model.menus;
  const levels = menus.levelsOf(row);
  const own = menus.source.useFacts(hold ? levels.own : undefined);
  const parent = menus.source.useFacts(hold ? levels.parent : undefined);
  const sessions = menus.source.useLevel(undefined, []);
  const menu = hold ? menus.menu(row, { own, parent, sessions }) : undefined;
  const ready = menu?.kind === 'ready';
  const items = ready ? menu.items : [];
  const others = items.filter((i) => !primary.includes(i.id));
  const end = ready ? menu.end : [];
  const current = [...items, ...end].find((i) => i.id === dialog);
  const action = useAction();
  const [acting, setActing] = useState(false);
  const text = useMessageText();
  const body = useRef<HTMLDivElement>(null);
  const from = useRef('');
  const generation = useRef(0);
  const trigger = () => original.parentElement?.querySelector<HTMLElement>('[data-sidebar-project]');
  // The host updates its localized label during commit, after render read
  // the old name. Mirror it before paint, including inline phone renames.
  useLayoutEffect(() => {
    const button = trigger();
    if (button && original.ariaLabel && original.ariaLabel !== button.ariaLabel)
      button.ariaLabel = original.ariaLabel;
  }, [original, row.name, narrow, text]);
  function focusTarget() {
    const target = trigger();
    if (target?.getClientRects().length) return target;
    const rail = original.closest('[data-coding-rail]');
    return rail?.querySelector<HTMLElement>('[data-clear-tag]') ??
      rail?.querySelector<HTMLElement>('[data-tag-trigger]');
  }
  function visit(next: typeof panel) {
    body.current?.focus({ preventScroll: true });
    from.current = panel === 'edit' ? 'tags' : '';
    setPanel(next);
  }
  useLayoutEffect(() => {
    if (!showing) {
      generation.current++;
      from.current = '';
      setActing(false);
      setPanel('main');
      return;
    }
    if (!ready || (sheet && !from.current)) return;
    const frame = requestAnimationFrame(() => {
      const prior =
        panel === 'main' && from.current
          ? `[data-coding-action="son.appearance.${from.current}"]`
          : panel === 'edit'
            ? '[data-tag-cancel]'
            : 'button:enabled,a';
      const next = body.current?.querySelector<HTMLElement>(prior);
      next?.focus({ preventScroll: true });
      if (sheet) next?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [showing, sheet, ready, panel]);
  useLayoutEffect(() => {
    if (dialog && menu && menu.kind !== 'loading' && current?.kind !== 'dialog') setDialog(undefined);
  }, [dialog, menu, current]);
  useLayoutEffect(() => {
    const line = original.closest('[data-coding-item-of="place"]')?.firstElementChild;
    if (!(line instanceof HTMLElement)) return;
    const open = (event: Event) => {
      if (
        event instanceof KeyboardEvent &&
        !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10'))
      )
        return;
      // The rename field keeps the browser's menu, not this one or Pi's.
      if (event.target instanceof Element && event.target.closest('[data-workspace-rename]')) {
        event.stopPropagation();
        return;
      }
      if (!trigger() || original.disabled || !line.getClientRects().length) return;
      event.preventDefault();
      event.stopPropagation();
      if (narrow) setSheet(true);
      else popup.onOpenChange(true);
    };
    line.addEventListener('contextmenu', open, true);
    line.addEventListener('keydown', open, true);
    return () => {
      line.removeEventListener('contextmenu', open, true);
      line.removeEventListener('keydown', open, true);
    };
  }, [original, narrow, popup.onOpenChange]);
  // Use the same ordered actions and live capabilities on both surfaces.
  // Only Pi's RowSheet owns the phone history entry and dialog handoff.
  function actions(close: () => void, rename?: () => void) {
    function group(children: ReactNode) {
      return sheet ? <RowList>{children}</RowList> : <div data-project-group="">{children}</div>;
    }
    function button(id: string, label: string, Icon: ComponentType | undefined, run: () => void, danger = false) {
      return sheet ? (
        <ActionRow key={id} data={{ 'data-coding-action': id }} Icon={Icon} label={label}
          plain={!danger} danger={danger} disabled={action.pending} onChoose={run} />
      ) : (
        <button type="button" key={id} data-coding-action={id} data-danger={danger || undefined}
          disabled={action.pending} onClick={run}>
          {Icon && <Icon />}{label}
        </button>
      );
    }
    function render(item: Entry) {
      const Icon = typeof item.icon === 'string' ? icons[item.icon] : item.icon;
      const title = text(item.title);
      const label = item.id === 'pi.coding.new' && title === 'New…' ? 'New in project…'
        : title;
      if (item.kind === 'link') {
        // Pi navigates and dismisses the active sheet as a single traversal.
        return sheet ? (
          <ActionRow key={item.id} data={{ 'data-coding-action': item.id }} Icon={Icon} label={label}
            plain={!item.danger} danger={item.danger} href={item.href} />
        ) : (
          <a key={item.id} data-coding-action={item.id} href={item.href} onClick={close}>
            {Icon && <Icon />}{label}
          </a>
        );
      }
      return button(item.id, label, Icon, async () => {
        if (item.kind === 'dialog') {
          if (item.dialog.kind === 'rename' && rename) {
            renameBase.current = row.name;
            return rename();
          }
          if (sheet) asked.current = item.id;
          else {
            // Give the dialog a return target that outlives the closing menu.
            focusTarget()?.focus({ preventScroll: true });
            setDialog(item.id);
          }
          close();
          return;
        }
        const opened = generation.current;
        setActing(true);
        const result = await action.run(item.run);
        if (result.kind === 'busy') return;
        if (result.kind === 'done' && opened === generation.current) close();
        else setActing(false);
      }, item.danger);
    }
    return (
      <div ref={body} className={sheet ? styles.sheetActions : styles.actions}
        data-project-actions="" tabIndex={-1} onKeyDown={moveMenuFocus}>
        <ErrorLine text={action.error} />
        {!ready ? (
          menu?.kind === 'failed' ? <ErrorLine text={menu.error} />
            : menu?.kind === 'unavailable' ? <output data-coding-menu-unavailable="">Project unavailable.</output>
            : <output data-coding-menu-loading="">Loading…</output>
        ) : panel === 'edit' ? (
          <EditTags item={{ id: row.workspace, name: row.name }} back={() => visit('main')} />
        ) : (
          <>
            {group(<>
              {primary.slice(0, 3).map((id) => items.find((i) => i.id === id)).map((i) => i && render(i))}
              {button('son.appearance.tags', 'Edit tags…', SellIcon, () => visit('edit'))}
              {items.filter((i) => primary.slice(3).includes(i.id)).map(render)}
            </>)}
            {!!others.length && group(others.map(render))}
            {!!end.length && group(end.map(render))}
          </>
        )}
      </div>
    );
  }
  const triggerProps = {
    className: original.className,
    'data-sidebar-project': '',
    'data-coding-more': '',
    'aria-label': original.ariaLabel ?? `Actions for ${row.name}`,
    hierarchy: 'tertiary' as const,
  };
  const rename = items.find((item) => item.id === 'pi.coding.rename');
  const renameDialog = rename?.kind === 'dialog' && rename.dialog.kind === 'rename' ? rename.dialog : undefined;
  return (
    <>
      {sheet || (narrow && !popup.open) ? (
        <>
          <IconButton {...triggerProps} aria-haspopup="dialog" aria-expanded={sheet} onClick={() => setSheet(true)}>
            <MoreHorizIcon />
          </IconButton>
          {sheet && (
            <RowSheet
              data={{ 'data-coding-menu-sheet': '', 'data-project-sheet': '' }}
              Icon={FolderIcon}
              title={row.name}
              line={panel === 'edit' ? 'Edit tags' : 'Project'}
              onRename={renameDialog && (async (name, ctx) => {
                // RowSheet compares against the live title on blur. If it
                // changed remotely, don't send the untouched old name back.
                if (name === renameBase.current.trim()) return;
                if (row.name !== renameBase.current)
                  throw new Error('Project renamed elsewhere. Cancel and reopen Rename to edit the new title.');
                await renameDialog.rename(name, ctx);
              })}
              onClose={() => {
                setSheet(false);
                const next = asked.current;
                asked.current = undefined;
                setDialog(next);
                // If filtering hides the row, Pi cannot restore its own focus.
                // Don't steal it on navigation, Back, or handoff to a dialog.
                if (!next && !trigger()?.getClientRects().length) {
                  requestAnimationFrame(() => {
                    const target = focusTarget();
                    if (target?.closest('[data-coding-drawer]') && target.getClientRects().length &&
                        !document.querySelector('[data-things-row-sheet]'))
                      target.focus({ preventScroll: true });
                  });
                }
              }}
            >
              {({ close, rename }) => actions(close, rename)}
            </RowSheet>
          )}
        </>
      ) : (
        <Popover.Root popup={popup}>
          <Popover.Trigger render={<IconButton {...triggerProps}><MoreHorizIcon /></IconButton>} />
          <Popover.Portal>
            <Popover.Positioner align="end" side="bottom" sideOffset={4}>
              <Popover.Popup
                aria-label={`Actions for ${row.name}`}
                className={styles.quick}
                data-project-popup=""
                data-coding-menu=""
                aria-busy={acting}
                initialFocus={body}
                finalFocus={dialog ? false : () => focusTarget() ?? false}
              >
                <Shown kept={acting || !popup.open}>{actions(() => popup.onOpenChange(false))}</Shown>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>
      )}
      {current?.kind === 'dialog' && (
        <Destination dialog={current.dialog} original={original} close={() => setDialog(undefined)} />
      )}
    </>
  );
});
