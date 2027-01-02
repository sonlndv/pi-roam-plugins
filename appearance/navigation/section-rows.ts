import { useMe } from '@earendil-works/pi-roam/v1/web';
import { markOf } from '@earendil-works/pi-roam/v1/web/sessions';
import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import type { RailRow } from '@earendil-works/pi-roam/v1/web/coding';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { type Book } from './placement.ts';
import { bandId, rowBand } from './project-filter.ts';
import type { Sort } from './order.ts';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import type { RolePlaceRow } from '@earendil-works/pi-roam/v1';
import type { Layout } from './section-layout.ts';

import styles from './sections.module.css';

import { planSections, foldKey, type SectionViews } from './section-plan.ts';
// Resolve only the IDs in the admitted Pi root. A book never supplies a row, title or URL.
async function fingerprint(prefix: string, id: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(prefix + id));
  return Array.from(new Uint8Array(bytes), (v) => v.toString(16).padStart(2, '0')).join('');
}
function useKeys(person: string, rows: readonly OrganizedRow[]) {
  const [cache, setCache] = useState(new Map<string, string>());
  const [failed, setFailed] = useState(!globalThis.crypto?.subtle);
  useEffect(() => {
    const missing = rows.filter((row) => !cache.has(row.identity));
    if (!missing.length || failed) return;
    let cancelled = false;
    Promise.all(
      missing.map(async ({ identity }) => [identity, await fingerprint(person, identity)] as const),
    ).then(
      (pairs) => {
        if (!cancelled) {
          setCache(new Map([...cache, ...pairs]));
          setFailed(false);
        }
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [person, rows, cache, failed]);
  return { cache, failed };
}
type OrganizedRow = {
  id: string;
  name: string;
  band: string;
  identity: string;
  unread: boolean;
};

export type SectionScope = {
  root: WorkspaceId;
  records: readonly RolePlaceRow[];
  sessions: readonly RailRow[] | undefined;
  workspaces: readonly string[];
  pins: ReadonlySet<string>;
  sort: Sort;
  items: ReadonlySet<string> | undefined;
};
export function useSectionRows(
  scope: SectionScope,
  book: Book,
  folds: readonly string[],
  views: SectionViews,
  available: boolean,
) {
  const { root, records, sessions, workspaces, pins, sort, items } = scope;
  const me = useMe();
  const recent = bandId(root, 'session');
  const workspaceBand = bandId(root, 'place');
  const rows = useMemo<OrganizedRow[]>(() => {
    const immediate = new Map(sessions?.map((row, i) => [String(row.workspace), { row, i }]));
    const workspaceOrder = new Map(workspaces.map((id, i) => [id, i]));
    const supported = records.flatMap<OrganizedRow>((row) => {
      const parent = row.path.at(-2)?.workspace;
      if (!parent || (row.kind !== Project.name && row.kind !== SessionWorkspace.name)) return [];
      const kind = row.kind === SessionWorkspace.name ? 'session' : 'place';
      const id = String(row.workspace);
      const native = immediate.get(id)?.row;
      // Keep the original root-session key format. Workspace keys and nested
      // session keys use exactly the admitted direct parent, never a tag/section.
      const identity = `${parent}:${id}`;
      return [
        {
          id,
          name: row.name,
          band: rowBand(
            row.path.map((p) => p.workspace),
            kind,
          ),
          identity,
          unread:
            native?.kind === 'workspace' &&
            native.presence.kind === 'present' &&
            markOf(native.presence) === 'unread',
        },
      ];
    });
    return supported.sort((a, b) =>
      a.band !== b.band
        ? a.band.localeCompare(b.band)
        : a.band === recent
          ? (immediate.get(a.id)?.i ?? Infinity) - (immediate.get(b.id)?.i ?? Infinity)
          : a.band === workspaceBand
            ? (workspaceOrder.get(a.id) ?? Infinity) - (workspaceOrder.get(b.id) ?? Infinity)
            : 0,
    );
  }, [records, sessions, workspaces, recent, workspaceBand]);
  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const { cache, failed } = useKeys(`${me?.kind === 'person' ? me.person : ''}:`, rows);
  const loaded = !failed && available;
  const keys = useMemo(
    () =>
      new Map(
        rows.flatMap((row) => {
          const key = cache.get(row.identity);
          return key ? [[row.id, key] as const] : [];
        }),
      ),
    [rows, cache],
  );
  const plan = useMemo(
    () => planSections({ rows, keys, book, folds, items, pins, sort, views, recent, workspaceBand }),
    [rows, keys, book, folds, items, pins, sort, views, recent, workspaceBand],
  );
  const material = useHeaders(loaded ? plan.layouts : undefined, recent);
  return { rows, byId, keys, failed, loaded, recent, workspaceBand, material, placements: plan.index };
}

type Header = {
  rootChat: boolean;
  group: string;
  element: HTMLLIElement;
  folded: boolean;
  filtered: boolean;
};

function useHeaders(plans: ReturnType<typeof planSections>['layouts'] | undefined, recent: string) {
  const previousHeaders = useRef(new Map<string, HTMLLIElement>());
  const material = useMemo(() => {
    const headers = new Map<string, Header>();
    const layouts = new Map<string, Layout>();
    for (const [band, layout] of plans ?? []) {
      const zones = layout.zones.map((zone) => {
        if (!zone.id) return zone;
        const key = foldKey(recent, band, zone.id);
        let element = previousHeaders.current.get(key);
        if (!element) {
          element = document.createElement('li');
          element.dataset.chatGroup = zone.id;
          element.dataset.chatZone = zone.id;
          element.className = styles.header;
          element.toggleAttribute('data-personal-section', band === recent);
        }
        headers.set(key, {
          rootChat: band === recent,
          group: zone.id,
          element,
          folded: zone.folded,
          filtered: layout.filtered,
        });
        return { ...zone, header: element };
      });
      layouts.set(band, { ...layout, zones });
    }
    return { headers, layouts };
  }, [plans, recent]);
  useLayoutEffect(() => {
    previousHeaders.current = new Map([...material.headers].map(([key, value]) => [key, value.element]));
  }, [material]);
  return material;
}
