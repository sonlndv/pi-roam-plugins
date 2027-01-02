import { useSectionRows, type SectionScope } from './section-rows.ts';
import { customized, foldKey, viewFor, type SectionView, type SectionViews } from './section-plan.ts';
import { type Origin, type Panel } from './section-dialog.tsx';

import { afterRowSheet } from './row-sheet.ts';
import { visibleSectionOrigin } from './section-dialog-position.ts';
import { useAction, useHeld, useHost, slotOf, usePageSlot, plugin } from '@earendil-works/pi-roam/v1/web';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { parseViews, updateView } from './section-views.ts';
import { ChatSections } from './contract.ts';
import { parseProjectOrder } from './project-order.ts';
import { normalized, validName } from './names.ts';
import { KEY_LIMIT, sendBook } from './section-changes.ts';
import { fit, moveSection, placeInBand, reconcile, type Book } from './placement.ts';

import type { mountProjectOrder } from './native-project-order.ts';
import { bindChatDrag } from './section-drag.ts';

export const COMMANDS = ['create-section', 'move-section', 'chat-up', 'chat-down'] as const;
type Command = (typeof COMMANDS)[number];
export type SectionControls = {
  offers: (id: string, action: Command) => boolean;
  run: (id: string, action: Command) => void;
};
type Mount = ReturnType<typeof mountProjectOrder>;
const Folded = plugin('son.appearance').pageSlot<readonly string[]>('section-folds', {
  initial: [],
  stored: { version: 1, parse: parseProjectOrder, evict: 'last', sync: true },
});
const Views = plugin('son.appearance').pageSlot<SectionViews>('chat-section-views', {
  initial: {},
  stored: { version: 1, parse: parseViews, evict: 'last', sync: true },
});
const READ = ['current'] as const;
const OFFLINE = 'Not saved. Reconnect and try again.';
const blank: Book = { groups: [], loose: [] };
export type Presentation = {
  mount: Mount | undefined;
  opened: boolean;
  expand: () => void;
  connected: boolean;
};
export function useSectionController(
  scope: SectionScope,
  { mount, opened, expand, connected }: Presentation,
) {
  const { root, pins } = scope;
  const held = useHeld(ChatSections, {}, READ);
  const action = useAction();
  const host = useHost();
  const [folds] = usePageSlot(Folded, root);
  const [views] = usePageSlot(Views, root);
  const [panel, setPanel] = useState<Panel>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [failure, setFailure] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const anchor = useRef<Origin>(() => null);
  const revision = useRef<number>(undefined);
  const opening = useRef(0);
  const rail = mount?.rail;
  const record = held.kind === 'ready' ? held.held.data.current : undefined;
  const groups = record?.book.groups ?? blank.groups;
  // The book is intentionally not reconstructed from a visible list. Move
  // from a draft of the whole revision, retaining every other band's entries.
  const book = record?.book ?? blank;
  // A dragged row is shown where it was dropped while that is being saved. The next book of the server, or a refusal,
  // takes over; edits always start from the server's book.
  const [dropped, setDropped] = useState<{ book: Book; revision: number }>();
  const shown = dropped && dropped.revision === record?.revision ? dropped.book : book;
  const { rows, byId, keys, failed, loaded, recent, workspaceBand, material, placements } = useSectionRows(
    scope,
    shown,
    folds,
    views,
    !!record,
  );
  // A panel opened before the book loads edits the first one that arrives.
  useLayoutEffect(() => {
    if (panel) revision.current ??= record?.revision;
  }, [panel, record]);
  const open = (next: Panel, origin?: Origin) => {
    if (origin) {
      opening.current++;
      anchor.current = origin;
      revision.current = record?.revision;
    }
    setError('');
    setPanel(next);
  };
  function close() {
    setPanel(undefined);
    setError('');
    const target = anchor.current;
    const closed = ++opening.current;
    requestAnimationFrame(() => {
      if (closed !== opening.current) return;
      const origin = target();
      const el = visibleSectionOrigin(origin) ? origin : button.current;
      const drawer = el?.closest('[data-coding-drawer-kept]');
      if (drawer && !drawer.hasAttribute('data-coding-drawer')) return;
      if (el && visibleSectionOrigin(el)) el.focus({ preventScroll: true });
    });
  }
  function say(message: string, problem = true) {
    setStatus(message);
    setFailure(problem);
  }
  function report(problem: string) {
    if (panel) setError(problem);
    else say(problem);
  }
  useEffect(() => {
    if (status) {
      const timer = setTimeout(() => setStatus(''), 3500);
      return () => clearTimeout(timer);
    }
  }, [status]);
  function fold(change: (saved: readonly string[]) => readonly string[]) {
    if (!slotOf(host, Folded, root).set(change)) say('The fold changed here but could not be saved on this device.');
  }
  function toggleFold(id: string) {
    fold((saved) => (saved.includes(id) ? saved.filter((k) => k !== id) : [...saved, id]));
  }
  function reveal(id: string, band?: string) {
    if (!id && (!band || band === recent) && !opened) expand();
    const key = foldKey(recent, band ?? recent, id);
    if (folds.includes(key)) fold((saved) => saved.filter((k) => k !== key));
  }
  // A save acknowledgement can precede the authorized live book or the DOM commit.
  const [created, setCreated] = useState<{ key: string; opening: number }>();
  useLayoutEffect(() => {
    if (!created) return;
    const header = material.headers.get(created.key)?.element;
    if (!header || !mount) return;
    const frame = requestAnimationFrame(() => {
      if (created.opening === opening.current && header.isConnected)
        header.scrollIntoView({ block: 'nearest', behavior: 'instant' });
      setCreated(undefined);
    });
    return () => cancelAnimationFrame(frame);
  }, [created, material, mount]);
  const saving = useRef<{ refused: boolean }>(undefined);
  const [pending, setPending] = useState(false);
  async function save(wanted: Book, message: string, destination?: string, band?: string) {
    if (!record || held.kind !== 'ready' || !loaded) return;
    const next = fit(wanted, KEY_LIMIT, new Set(keys.values()));
    if (saving.current) {
      saving.current.refused = true;
      report('The last change is still saving. Try again.');
      return;
    }
    if (!connected) {
      report(OFFLINE);
      return;
    }
    if (panel && revision.current !== record.revision) {
      setError('Sections changed elsewhere. Close this menu and try again.');
      return;
    }
    if (next === book) {
      if (panel) close();
      return;
    }
    const started = opening.current;
    const run = (saving.current = { refused: false });
    setPending(true);
    const direct = !panel;
    if (direct) {
      setDropped({ book: next, revision: record.revision });
      if (destination !== undefined) reveal(destination, band);
    }
    try {
      const result = await action.run((ctx) => sendBook(held.held.plain, record, next, ctx));
      const problem =
        result.kind === 'done' ? result.value : 'Save not confirmed. Check the latest list before retrying.';
      if (problem) setDropped(undefined);
      // A dismissed sheet may finish saving after another one opened.
      // Keep its announcement but don't close or reset the new view.
      if (started !== opening.current) {
        say(problem || message, !!problem);
        return;
      }
      if (problem) {
        report(problem);
        return;
      }
      if (destination !== undefined && !direct) reveal(destination, band);
      if (panel) close();
      if (panel?.kind === 'new' && destination)
        setCreated({ key: foldKey(recent, band ?? recent, destination), opening: opening.current });
      // Leave the notice about a second change on screen.
      if (!run.refused) say(message, false);
    } finally {
      saving.current = undefined;
      setPending(false);
    }
  }
  function rowElement(id: string) {
    const row = mount?.rowOf(id);
    const meta = byId.get(id);
    return row?.isConnected && meta && mount?.bandOf(row) === meta.band ? row : undefined;
  }
  function visibleRow(id: string) {
    const row = rowElement(id);
    if (!row || row.closest('[inert]')) return false;
    return (
      row.checkVisibility?.({ visibilityProperty: true }) ??
      (row.getClientRects().length > 0 && getComputedStyle(row).visibility === 'visible')
    );
  }
  function admitted(id: string) {
    return (
      loaded && keys.has(id) && !!rowElement(id) && !(byId.get(id)?.band === workspaceBand && pins.has(id))
    );
  }
  function position(id: string) {
    const layout = material.layouts.get(byId.get(id)?.band ?? '');
    const zone = layout?.zones.find((z) => z.ids.includes(id));
    const members = zone?.ids.filter((x) => !!rowElement(x)) ?? [];
    return { layout, zone, members, index: members.indexOf(id), rootChat: byId.get(id)?.band === recent };
  }
  function draftFor(id: string) {
    const key = keys.get(id);
    if (!key) return book;
    const band = byId.get(id)?.band;
    const local = rows
      .filter((row) => row.band === band && admitted(row.id))
      .flatMap((row) => keys.get(row.id) ?? []);
    return reconcile(book, local);
  }
  function transfer(id: string, group: string, before: string | null) {
    const row = byId.get(id);
    if (
      !row ||
      !admitted(id) ||
      (group && !visibleRow(id)) ||
      (before !== null && (!admitted(before) || byId.get(before)?.band !== row.band))
    ) {
      const issue = 'The list changed. Review the latest list and try again.';
      report(issue);
      return;
    }
    const known = new Set([keys.get(id)!]);
    if (before) known.add(keys.get(before)!);
    const next = placeInBand(draftFor(id), known, keys.get(id)!, group, before ? keys.get(before)! : null);
    void save(
      next,
      group ? 'Filed in ' + groups.find((g) => g.id === group)?.name + '.' : 'Removed from section.',
      group,
      row.band,
    );
  }
  const handoff = useRef<MutationObserver | undefined>(undefined);
  useLayoutEffect(() => () => handoff.current?.disconnect(), [rail, root]);
  const controls = useRef<SectionControls>({ offers: () => false, run: () => {} });
  useLayoutEffect(() => {
    controls.current = {
      offers(id, cmd) {
        if (!connected || !admitted(id)) return false;
        if (!visibleRow(id)) {
          return cmd === 'move-section' && !!placements.get(keys.get(id)!)?.group;
        }
        if (cmd === 'create-section') return !groups.length;
        if (cmd === 'move-section') return !!groups.length;
        const { zone, members, index } = position(id);
        if (!zone?.manual) return false;
        return index >= 0 && (cmd === 'chat-up' ? index > 0 : index < members.length - 1);
      },
      run(id, cmd) {
        if (cmd === 'chat-up' || cmd === 'chat-down') {
          const { zone, members, index } = position(id);
          if (zone?.manual && index >= 0)
            transfer(id, zone.id, members[cmd === 'chat-up' ? index - 1 : index + 2] ?? null);
          return;
        }
        if (!rail) return;
        // Resolve the same admitted row at layout/return time, not the old menu's element.
        const target = () => rowElement(id)?.querySelector<HTMLElement>('[data-coding-more]');
        handoff.current?.disconnect();
        handoff.current = afterRowSheet(rail, cmd, () => {
          if (controls.current.offers(id, cmd))
            open(cmd === 'create-section' ? { kind: 'new', chat: id } : { kind: 'move', chat: id }, target);
        });
      },
    };
  });
  function moveGroup(from: string, to: string) {
    void save(moveSection(book, from, to), 'Section moved.');
  }
  const drag = useRef({ transfer, moveGroup });
  useLayoutEffect(() => {
    drag.current = { transfer, moveGroup };
  });
  const hasDrag = connected && loaded && groups.length > 0;
  useLayoutEffect(() => {
    if (!rail || !hasDrag) return;
    return bindChatDrag(rail, (drop) => {
      if (drop.kind === 'section') drag.current.moveGroup(drop.from, drop.to);
      else drag.current.transfer(drop.chat, drop.group, drop.before);
    });
  }, [rail, hasDrag, record?.revision]);
  const selected = panel && 'group' in panel ? groups.find((g) => g.id === panel.group) : undefined;
  function editor(name: string) {
    if (panel?.kind !== 'new' && panel?.kind !== 'rename') return;
    const value = name.trim();
    if (!validName(value)) {
      setError('Enter a visible section name.');
      return;
    }
    if (groups.some((g) => g !== selected && normalized(g.name) === normalized(value))) {
      setError('That section already exists.');
      return;
    }
    if (panel.kind === 'rename') {
      if (selected)
        void save(
          { ...book, groups: groups.map((g) => (g === selected ? { ...g, name: value } : g)) },
          'Section renamed.',
        );
      return;
    }
    if (panel.kind !== 'new') return;
    if (panel.chat && (!admitted(panel.chat) || !visibleRow(panel.chat))) {
      setError('That row is no longer available.');
      return;
    }
    const id = crypto.randomUUID();
    const next = {
      ...(panel.chat ? draftFor(panel.chat) : book),
      groups: [{ id, name: value, keys: [] }, ...groups],
    };
    const key = panel.chat ? keys.get(panel.chat) : undefined;
    void save(
      key ? placeInBand(next, new Set([key]), key, id, null) : next,
      'Created ' + value + '.',
      id,
      panel.chat ? byId.get(panel.chat)?.band : undefined,
    );
  }
  function reorder(delta: number) {
    if (!selected) return;
    const target = groups[groups.indexOf(selected) + delta];
    if (target) moveGroup(selected.id, target.id);
  }
  function remove() {
    if (!selected) return;
    const rest = groups.filter((g) => g !== selected);
    void save({ loose: [...book.loose, ...selected.keys], groups: rest }, 'Section removed.');
  }
  const viewId = panel && 'group' in panel ? panel.group : '';
  const view = viewFor(views, viewId);
  function choose(next: SectionView) {
    if (viewId && !selected) return;
    if (!slotOf(host, Views, root).set((current) => updateView(current, groups, viewId, next)))
      say('View changed here but could not be saved on this device.');
    close();
  }
  const source =
    panel && 'chat' in panel && panel.chat && admitted(panel.chat)
      ? rows.find((row) => row.id === panel.chat)?.name
      : undefined;

  const unavailable =
    failed || !globalThis.crypto?.subtle || held.kind === 'failed' || held.kind === 'unavailable';
  function groupOf(id: string) {
    const group = placements.get(keys.get(id)!)?.group;
    return groups.find((g) => g.id === group);
  }
  return {
    menu: {
      panel,
      selected,
      active: customized(view),
      groups,
      view,
      rows,
      source,
      loaded,
      unavailable,
      pending,
      error,
    },
    commands: {
      open,
      close,
      choose,
      editor,
      remove,
      reorder,
      transfer,
      visibleRow,
      admitted,
      position,
      groupOf,
    },
    rail: { views, material, button, anchor, status, failure, toggleFold, controls },
  };
}
