import { Button, IconButton, Input } from '@earendil-works/elanor-react';
import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import { CodingApp } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import {
  AddIcon,
  AddThing,
  ArchiveIcon,
  ArrowBackIcon,
  ChevronRightIcon,
  ConfirmSheet,
  DeleteIcon,
  EditIcon,
  ErrorLine,
  homePath,
  ManageDialog,
  MoreHorizIcon,
  MoveDialog,
  MoveUpIcon,
  navigate,
  PersonAddIcon,
  Popover,
  SettingsIcon,
  SheetFrame,
  UnarchiveIcon,
  useAction,
  useMessageText,
  usePopup,
  VisibilityIcon,
  VisibilityOffIcon,
} from '@earendil-works/pi-roam/v1/web';
import type { RailModel, RailRow, RowMenu } from '@earendil-works/pi-roam/v1/web/coding';
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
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
  'son.sidebar.project-pin',
  'son.sidebar.project-pinned',
  'pi.coding.rename',
];
const start = new Map([
  [SessionWorkspace.name, (place: WorkspaceId) => navigate(homePath(['~new', place], CodingApp))],
]);
function Edit({ item, back, close }: { item: Item; back: () => void; close: () => void }) {
  const { data, kind, save, busy } = useProject(item.id);
  if (!data)
    return (
      <output className={styles.info}>{kind === 'loading' ? 'Loading tags…' : 'Project unavailable.'}</output>
    );
  return <ProjectEditor library={data} item={item} busy={busy} save={save} back={back} close={close} />;
}

function Rename({ dialog, close }: { dialog: Extract<Dialog, { kind: 'rename' }>; close: () => void }) {
  const [name, setName] = useState(dialog.name);
  const action = useAction();
  return (
    <SheetFrame title="Rename project" onClose={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            name.trim() &&
            !action.pending &&
            (await action.run((c) => dialog.rename(name.trim(), c))).kind === 'done'
          )
            close();
        }}
      >
        <Input autoFocus aria-label="Project name" value={name} onValueChange={setName} />
        <ErrorLine text={action.error} />
        <Button type="submit" pending={action.pending} disabled={!name.trim()}>
          Rename
        </Button>
      </form>
    </SheetFrame>
  );
}

// Only use the current menu's dialog: demotion or disappearance withdraws it.
function Destination({ dialog: d, close }: { dialog: Dialog; close: () => void }) {
  switch (d.kind) {
    case 'rename':
      return <Rename dialog={d} close={close} />;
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
          act="Delete"
          data={{ 'data-coding-confirm': '' }}
          onClose={close}
          onConfirm={d.remove}
          title={`Delete “${d.name}”?`}
          text="This deletes the project and everything in it for everyone, including places, sessions and things you can’t see. This can’t be undone."
        />
      );
    case 'move-thing':
      return null;
  }
}
function arrows(e: KeyboardEvent<HTMLDivElement>) {
  if (e.target instanceof HTMLInputElement || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing)
    return;
  const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:enabled,a[href],input'));
  const i = rows.indexOf(document.activeElement as HTMLElement);
  const pos: Record<string, number> = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 };
  const next = pos[e.key];
  if (next === undefined || !rows.length) return;
  e.preventDefault();
  rows[(next + rows.length) % rows.length]?.focus();
}
export function ProjectMenu({
  row,
  model,
  original,
}: {
  row: RailRow;
  model: RailModel;
  original: HTMLButtonElement;
}) {
  const popup = usePopup();
  const [panel, setPanel] = useState<'main' | 'more' | 'edit'>('main');
  const [dialog, setDialog] = useState<string>();
  const hold = popup.open || !!dialog;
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
  const text = useMessageText();
  const body = useRef<HTMLDivElement>(null);
  const from = useRef('');
  const generation = useRef(0);
  const trigger = () => original.parentElement?.querySelector<HTMLElement>('[data-sidebar-project]');
  const close = () => popup.onOpenChange(false);
  function visit(next: typeof panel) {
    body.current?.focus({ preventScroll: true });
    from.current = panel === 'edit' ? 'tags' : panel;
    setPanel(next);
  }
  useLayoutEffect(() => {
    if (!popup.open) {
      generation.current++;
      from.current = '';
      setPanel('main');
      return;
    }
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      const prior =
        panel === 'main' && from.current
          ? `[data-coding-action="son.sidebar.${from.current}"]`
          : panel === 'edit'
            ? '[data-tag-cancel]'
            : 'button:enabled,a';
      body.current?.querySelector<HTMLElement>(prior)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [popup.open, ready, panel]);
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
      if (!trigger() || original.disabled || !line.getClientRects().length) return;
      event.preventDefault();
      event.stopPropagation();
      popup.onOpenChange(true);
    };
    line.addEventListener('contextmenu', open, true);
    line.addEventListener('keydown', open, true);
    return () => {
      line.removeEventListener('contextmenu', open, true);
      line.removeEventListener('keydown', open, true);
    };
  }, [original, popup.onOpenChange]);
  function render(item: Entry) {
    const Icon = typeof item.icon === 'string' ? icons[item.icon] : item.icon;
    const label =
      item.id === 'pi.coding.new'
        ? 'New in project…'
        : item.id === 'pi.coding.move'
          ? 'Move to…'
          : text(item.title);
    const content = (
      <>
        {Icon && <Icon />}
        {label}
      </>
    );
    if (item.kind === 'link')
      return (
        <a key={item.id} data-coding-action={item.id} href={item.href} onClick={close}>
          {content}
        </a>
      );
    return (
      <button
        type="button"
        key={item.id}
        data-coding-action={item.id}
        data-danger={item.danger || undefined}
        disabled={action.pending}
        onClick={async () => {
          if (item.kind === 'dialog') {
            setDialog(item.id);
            close();
            return;
          }
          const opened = generation.current;
          const result = await action.run(item.run);
          if (result.kind === 'done' && opened === generation.current) close();
        }}
      >
        {content}
      </button>
    );
  }
  return (
    <>
      <Popover.Root popup={popup}>
        <Popover.Trigger
          render={
            <IconButton
              className={original.className}
              data-sidebar-project=""
              data-coding-more=""
              aria-label={original.ariaLabel ?? `Actions for ${row.name}`}
              hierarchy="tertiary"
            >
              <MoreHorizIcon />
            </IconButton>
          }
        />
        <Popover.Portal>
          <Popover.Positioner align="end" sideOffset={4}>
            <Popover.Popup
              aria-label={`Actions for ${row.name}`}
              className={styles.quick}
              data-project-popup=""
              data-coding-menu=""
              initialFocus={false}
              onKeyDown={arrows}
              finalFocus={() => {
                const target = trigger();
                if (target?.getClientRects().length) return target;
                return (
                  document.querySelector<HTMLElement>('[data-show-all]') ??
                  document.querySelector<HTMLElement>('[data-tag-trigger]') ??
                  false
                );
              }}
            >
              <div ref={body} className={styles.actions} data-project-actions="" tabIndex={-1}>
                <ErrorLine text={action.error} />
                {!ready ? (
                  <output>
                    {menu?.kind === 'failed'
                      ? menu.error
                      : menu?.kind === 'unavailable'
                        ? 'Project unavailable.'
                        : 'Loading…'}
                  </output>
                ) : panel === 'edit' ? (
                  <Edit
                    item={{ id: row.workspace, name: row.name }}
                    close={close}
                    back={() => visit('main')}
                  />
                ) : panel === 'more' ? (
                  <>
                    <div data-project-group="">
                      <button
                        type="button"
                        data-coding-action="son.sidebar.back"
                        onClick={() => visit('main')}
                      >
                        <ArrowBackIcon />
                        Back
                      </button>
                    </div>
                    {!!others.length && <div data-project-group="">{others.map(render)}</div>}
                    {!!end.length && <div data-project-group="">{end.map(render)}</div>}
                  </>
                ) : (
                  <>
                    <div data-project-group="">
                      {primary
                        .slice(0, 3)
                        .map((id) => items.find((i) => i.id === id))
                        .map((i) => i && render(i))}
                      <button
                        type="button"
                        data-coding-action="son.sidebar.tags"
                        onClick={() => visit('edit')}
                      >
                        <SellIcon />
                        Edit tags…
                      </button>
                      {items.filter((i) => i.id === 'pi.coding.rename').map(render)}
                    </div>
                    {(others.length > 0 || end.length > 0) && (
                      <div data-project-group="">
                        <button
                          type="button"
                          data-coding-action="son.sidebar.more"
                          onClick={() => visit('more')}
                        >
                          <ChevronRightIcon />
                          More
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
      {current?.kind === 'dialog' && (
        <Destination dialog={current.dialog} close={() => setDialog(undefined)} />
      )}
    </>
  );
}
