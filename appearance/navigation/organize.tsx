import { Input } from '@earendil-works/elanor-react';
import { CheckIcon } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { composing } from './composing.ts';
import { moveMenuFocus } from './menu-focus.ts';
import { sortNames, type Sort } from './order.ts';
import type { Filter } from './project-filter.ts';
import { ArrangeIcon, SlidersIcon } from './rail-icons.tsx';
import { SellIcon } from './sell.tsx';
import { WorkspaceMenu, type useWorkspaceMenu } from './workspace-menu.tsx';
import styles from './tags.module.css';

type Popup = ReturnType<typeof useWorkspaceMenu>;
type Choice = { id: string; label: string; count?: number };
type Tags = {
  tags: readonly Choice[];
  filter: Filter;
  total?: number;
  /** Undefined while the counts load. */
  untagged?: number;
  select: (id: string) => void;
  revision?: number;
};
type Props = Tags & {
  popup: Popup;
  trigger: RefObject<HTMLButtonElement | null>;
  heading: HTMLButtonElement;
  sort: Sort;
  setSort: (value: Sort) => void;
  arrange?: (restore: () => void) => void;
  manage: () => void;
};

const chosen = (filter: Filter) => (filter === 'untagged' ? ['untagged'] : filter);

/** The Projects heading opens the same menu: a second press, Shift+F10 or the menu key. */
function useHeadingMenu(
  heading: HTMLButtonElement,
  { show, phone, open: opened }: Popup,
  origin: RefObject<HTMLButtonElement | null>,
) {
  useLayoutEffect(() => {
    // A sheet gives the focus back itself. On a computer `restore` still needs the origin after closing.
    if (phone && !opened) origin.current = null;
  }, [phone, opened, origin]);
  useLayoutEffect(() => {
    const open = (event: Event) => {
      event.preventDefault();
      origin.current = heading;
      show(true);
    };
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) open(event);
    };
    heading.setAttribute('aria-keyshortcuts', 'Shift+F10');
    heading.addEventListener('contextmenu', open);
    heading.addEventListener('keydown', key);
    return () => {
      heading.removeAttribute('aria-keyshortcuts');
      heading.removeEventListener('contextmenu', open);
      heading.removeEventListener('keydown', key);
    };
  }, [heading, show, origin]);
}

/** Pi's sheet takes the focus itself when it opens. Hand it to the order in use, once. */
function useSheetFocus(popup: Popup, heading: HTMLButtonElement, current: RefObject<HTMLButtonElement | null>) {
  useLayoutEffect(() => {
    if (!popup.phone || !popup.open) return;
    const doc = heading.ownerDocument;
    const focusChoice = () => {
      const target = current.current;
      const focused = doc.activeElement;
      const sheet = target?.closest('[data-workspace-sheet]');
      if (!target || !focused || !sheet?.contains(focused)) return;
      doc.removeEventListener('focusin', focusChoice);
      if (focused !== target && focused.contains(target)) target.focus();
    };
    doc.addEventListener('focusin', focusChoice);
    focusChoice();
    return () => doc.removeEventListener('focusin', focusChoice);
  }, [heading, popup.phone, popup.open, current]);
}

/** Tags can be combined, so a tag keeps the menu open. All and Untagged end the choice. */
function TagChoices({ tags, filter, total, untagged, select, done }: Omit<Tags, 'revision'> & { done: () => void }) {
  const [query, setQuery] = useState('');
  const ids = chosen(filter);
  const term = query.trim().toLocaleLowerCase();
  const matching = tags.filter((tag) => tag.label.toLocaleLowerCase().includes(term));
  const choose = (id: string) => {
    select(id);
    setQuery('');
  };
  const choice = ({ id, label, count }: Choice, ends = false) => {
    const checked = id ? ids.includes(id) : !ids.length;
    return (
      <button
        key={id}
        type="button"
        className={styles.option}
        data-tag-option={id || 'all'}
        aria-pressed={checked}
        onClick={() => {
          choose(id);
          if (ends) done();
        }}
      >
        <span className={styles.tick}>{checked && <CheckIcon />}</span>
        <span className={styles.crop} title={label}>
          {label}
        </span>
        <span data-count="" className={styles.value}>
          {count}
        </span>
      </button>
    );
  };
  return (
    <div role="group" aria-label="Filter by">
      <div className={styles.label} aria-hidden="true">
        Filter by
      </div>
      {tags.length > 10 && (
        <Input
          aria-label="Find a tag"
          placeholder="Find a tag…"
          data-tag-search=""
          value={query}
          onValueChange={setQuery}
          onKeyDown={(event: KeyboardEvent) => {
            if (event.key !== 'Enter' || !matching[0] || composing(event)) return;
            event.preventDefault();
            choose(matching[0].id);
          }}
        />
      )}
      {choice({ id: '', label: 'All projects', count: total }, true)}
      {matching.map((tag) => choice(tag))}
      {term && !matching.length && (
        <div aria-live="polite" className={styles.info}>
          No matching tags
        </div>
      )}
      {untagged !== 0 && !term && choice({ id: 'untagged', label: 'Untagged', count: untagged }, true)}
    </div>
  );
}

/** One button sorts and filters the projects, as one does for Recent chats and for each section. */
export function ProjectOrganizer(props: Props) {
  const { popup, trigger, heading, sort, setSort, arrange, manage, revision, ...tags } = props;
  const current = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLButtonElement>(null);
  // What opens next on a computer takes the focus, so the closing menu must not.
  const leaving = useRef(false);
  const returnTarget = () => origin.current ?? trigger.current;
  useHeadingMenu(heading, popup, origin);
  useSheetFocus(popup, heading, current);

  const ids = chosen(tags.filter);
  const names = ids.map((id) =>
    id === 'untagged' ? 'Untagged' : (tags.tags.find((tag) => tag.id === id)?.label ?? 'Loading…'),
  );
  const state = [sortNames[sort], ...(names.length ? [names.join(' or ')] : [])].join(', ');

  return (
    <WorkspaceMenu
      menu={popup}
      button={
        <button
          type="button"
          ref={trigger}
          className={styles.trigger}
          data-tag-trigger=""
          data-sort={sort}
          data-active-tag={ids.length ? '' : undefined}
          data-view-active={ids.length || sort !== 'manual' ? '' : undefined}
          data-current={ids.join(',') || 'all'}
          data-revision={revision}
          aria-label={`Organize Projects: ${state}`}
          title={`Organize Projects · ${state} (Shift+F10)`}
        >
          <SlidersIcon />
        </button>
      }
      onKeyDown={(event) => moveMenuFocus(event, true)}
      initialFocus={current}
      restore={() => {
        const target = leaving.current ? null : returnTarget();
        leaving.current = false;
        origin.current = null;
        return target ?? false;
      }}
    >
      {(close) => {
        const leave = (next: (target: HTMLElement | null) => void) => {
          const target = returnTarget();
          leaving.current = !popup.phone;
          origin.current = null;
          close(() => next(target));
        };
        return (
          <div className={styles.panel} data-organize="root">
            <div role="group" aria-label="Sort by">
              <div className={styles.label} aria-hidden="true">
                Sort by
              </div>
              {(Object.keys(sortNames) as Sort[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  ref={mode === sort ? current : undefined}
                  data-sort-option={mode}
                  className={styles.option}
                  aria-pressed={mode === sort}
                  onClick={() => {
                    setSort(mode);
                    close();
                  }}
                >
                  <span className={styles.tick}>{mode === sort && <CheckIcon />}</span>
                  {sortNames[mode]}
                </button>
              ))}
            </div>
            <TagChoices {...tags} done={() => close()} />
            <div className={styles.more}>
              {arrange && (
                <button
                  type="button"
                  className={styles.option}
                  data-project-arrange=""
                  aria-haspopup="dialog"
                  onClick={() => leave((target) => arrange(() => target?.focus({ preventScroll: true })))}
                >
                  <ArrangeIcon />
                  {sort === 'manual' ? 'Arrange projects…' : 'Arrange pins…'}
                </button>
              )}
              <button
                type="button"
                className={styles.option}
                disabled={revision === undefined}
                data-tag-manage=""
                aria-haspopup="dialog"
                onClick={() => leave(manage)}
              >
                <SellIcon />
                Manage tags
              </button>
            </div>
          </div>
        );
      }}
    </WorkspaceMenu>
  );
}
