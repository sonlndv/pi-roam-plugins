import { Input } from '@earendil-works/elanor-react';
import { CheckIcon, CloseIcon, Popover, SettingsIcon, usePopup } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { Sort } from './order.ts';
import type { Filter } from './project-filter.ts';
import styles from './tags.module.css';

type Choice = { id: string; label: string; count?: number };
type Props = {
  trigger: RefObject<HTMLButtonElement | null>;
  sort: Sort;
  tags: readonly Choice[];
  filter: Filter;
  total?: number;
  untagged: number;
  select: (id: string) => void;
  revision?: number;
  manage: () => void;
};

// Elanor FilterAltIcon, Google Material Symbols, Apache-2.0 (ELANOR-ICON-NOTICE.md).
// Fill the funnel by omitting its inner cutout, without resizing the control.
const outline =
  'M456.18-192Q446-192 439-198.9t-7-17.1v-227L197-729q-9-12-2.74-25.5Q200.51-768 216-768h528q15.49 0 21.74 13.5Q772-741 763-729L528-443v227q0 10.2-6.88 17.1-6.89 6.9-17.06 6.9h-47.88Z';
function Funnel({ active }: { active: boolean }) {
  return (
    <svg viewBox="0 -960 960 960" fill="currentColor" aria-hidden="true" data-funnel="">
      <path d={active ? outline : `${outline}M480-498l162-198H317l163 198Zm0 0Z`} />
    </svg>
  );
}

export function Organize({ trigger, sort, tags, filter, total, untagged, select, revision, manage }: Props) {
  const popup = usePopup();
  const handingOff = useRef(false);
  const [query, setQuery] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const ids = filter === 'untagged' ? ['untagged'] : filter;
  const active = ids.length > 0;
  const names =
    filter === 'untagged'
      ? ['Untagged']
      : filter.map((id) => tags.find((t) => t.id === id)?.label ?? 'Loading…');
  const label = `Filter projects: ${names.join(', ') || 'All projects'}`;
  const term = query.trim().toLocaleLowerCase();
  const matching = tags.filter((t) => t.label.toLocaleLowerCase().includes(term));
  useLayoutEffect(() => {
    if (!popup.open) {
      setQuery('');
      return;
    }
    const frame = requestAnimationFrame(() => {
      const target =
        body.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]') ??
        body.current?.querySelector('button');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(frame);
  }, [popup.open]);

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return;
    if (event.target instanceof HTMLInputElement && event.key === 'Enter' && matching[0]) {
      event.preventDefault();
      choose(matching[0].id);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const list = Array.from(
        event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input'),
      );
      const index = list.indexOf(document.activeElement as HTMLElement);
      list[(index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
    }
  }
  function choose(id: string) {
    select(id);
    setQuery('');
  }
  function tagButton({ id, label, count }: Choice) {
    const checked = id ? ids.includes(id) : !active;
    return (
      <button
        key={id}
        type="button"
        className={styles.option}
        data-tag-option={id || 'all'}
        aria-pressed={checked}
        onClick={() => choose(id)}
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
  }

  return (
    <Popover.Root popup={popup}>
      <Popover.Trigger
        render={
          <button
            type="button"
            ref={trigger}
            className={styles.trigger}
            data-tag-trigger=""
            data-active-tag={active ? '' : undefined}
            data-current={ids.join(',') || 'all'}
            data-sort={sort}
            data-revision={revision}
            aria-label={label}
            title={active ? label : 'Filter projects by tag'}
          />
        }
      >
        <Funnel active={active} />
      </Popover.Trigger>
      {active && (
        <button
          type="button"
          className={styles.clear}
          data-clear-tag=""
          aria-label="Clear tag filter"
          title="Clear tag filter"
          onClick={() => {
            select('');
            trigger.current?.focus({ preventScroll: true });
          }}
        >
          <CloseIcon />
        </button>
      )}
      <Popover.Portal>
        <Popover.Positioner anchor={() => trigger.current?.parentElement ?? null} align="end" sideOffset={4}>
          <Popover.Popup
            onKeyDown={key}
            className={styles.menu}
            aria-label="Filter projects"
            initialFocus={false}
            finalFocus={() => {
              const restore = !handingOff.current;
              handingOff.current = false;
              return restore && trigger.current ? trigger.current : false;
            }}
          >
            <div className={styles.panel} data-organize="root" tabIndex={-1} ref={body}>
              {tags.length > 10 && (
                <Input
                  aria-label="Find a tag"
                  placeholder="Find a tag…"
                  data-tag-search=""
                  value={query}
                  onValueChange={setQuery}
                />
              )}
              <div className={styles.choices}>
                {tagButton({ id: '', label: 'All projects', count: total })}
                {matching.map(tagButton)}
                {term && !matching.length && (
                  <div aria-live="polite" className={styles.info}>
                    No matching tags
                  </div>
                )}
                {untagged > 0 && !term && tagButton({ id: 'untagged', label: 'Untagged', count: untagged })}
              </div>
              <button
                type="button"
                className={styles.option}
                disabled={revision === undefined}
                data-tag-manage=""
                onClick={() => {
                  handingOff.current = true;
                  popup.onOpenChange(false);
                  manage();
                }}
              >
                <SettingsIcon />
                Manage Tag
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
