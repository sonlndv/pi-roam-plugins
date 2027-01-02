// Pi 1.11 has no project-menu slot. Use one observer for the visible native
// placements, not one per project. Only a mounted alternative hides the original.
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkspaceId } from '@earendil-works/pi-roam/v1';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { KeepIcon } from '@earendil-works/pi-roam/v1/web';
import type { RailModel, RailRow } from '@earendil-works/pi-roam/v1/web/coding';
import { OpenMenus, ProjectMenu } from './project-menu.tsx';
import styles from './project-rail.module.css';
type Target = { id: string; slot: HTMLElement; original: HTMLButtonElement };
type Paths = ReadonlyMap<string, readonly WorkspaceId[]>;
type Props = {
  model: RailModel;
  anchor: RefObject<HTMLElement | null>;
  paths: Paths;
  rows: readonly RailRow[];
};
function menu(model: RailModel, target: Target, row: RailRow | undefined) {
  if (row?.kind !== 'workspace' || row.workspaceKind !== Project.name || row.presence.kind !== 'present')
    return null;
  return createPortal(
    <ProjectMenu model={model} row={row} original={target.original} />,
    target.slot,
    row.workspace,
  );
}
function Nested({ model, target, path }: { model: RailModel; target: Target; path: readonly WorkspaceId[] }) {
  const level = model.source.useLevel(path.at(-1), path);
  if (level.kind !== 'ready') return null;
  return menu(
    model,
    target,
    model.level(level.value).places.find((p) => p.workspace === target.id),
  );
}
export function ProjectPlacement({ model, anchor, paths, rows }: Props) {
  const [targets, setTargets] = useState<Target[]>([]);
  const pinTemplate = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const root = anchor.current?.closest<HTMLElement>('[data-coding-rail]');
    if (!root) return;
    const active = new Map<string, Target>();
    const place = '[data-coding-item-of="place"]';
    // Pi can replace all children of the same heading when translating it.
    // Move a decorative copy, never a React-owned child, into that heading.
    const source = pinTemplate.current?.firstElementChild;
    const pinIcon = source && root.ownerDocument.importNode(source, true);
    const update = () => {
      // Prefer Pi's own heading when a chat is pinned. Move the one decorative icon with it.
      const label =
        root.querySelector<HTMLElement>('[data-coding-pinned-label]') ??
        root.querySelector<HTMLElement>('[data-project-pin-label]');
      if (pinIcon && pinIcon.parentElement !== label) {
        if (label) label.append(pinIcon);
        else pinIcon.remove();
      }
      let changed = false;
      const gone = new Set(active.keys());
      for (const el of root.querySelectorAll<HTMLElement>(place)) {
        const id = el.dataset.codingItem;
        const line = el.firstElementChild;
        if (!id || !line) continue;
        const original = line.querySelector<HTMLButtonElement>(
          'button[data-coding-more]:not([data-sidebar-project])',
        );
        if (!original || original.disabled || !line.querySelector(`[data-coding-row="${CSS.escape(id)}"]`))
          continue;
        gone.delete(id);
        const prev = active.get(id);
        if (prev?.original === original && prev.slot.nextElementSibling === original) continue;
        prev?.slot.remove();
        const slot = document.createElement('span');
        slot.style.display = 'contents';
        original.before(slot);
        active.set(id, { slot, id, original });
        changed = true;
      }
      for (const id of gone) {
        active.get(id)?.slot.remove();
        active.delete(id);
        changed = true;
      }
      if (changed) setTargets([...active.values()]);
    };
    const observer = new MutationObserver(update);
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-coding-item', 'data-coding-item-of', 'disabled'],
    });
    update();
    return () => {
      observer.disconnect();
      pinIcon?.remove();
      for (const target of active.values()) target.slot.remove();
    };
  }, [anchor]);
  const direct = new Map<string, RailRow>(rows.map((r) => [r.workspace, r]));
  // A new value each render: an open menu follows the rail while closed ones stay put.
  return (
    <OpenMenus value={{}}>
      <span ref={pinTemplate} hidden>
        <KeepIcon className={styles.pinIcon} aria-hidden="true" />
      </span>
      {targets.map((t) => {
        const row = direct.get(t.id);
        if (row) return menu(model, t, row);
        const path = paths.get(t.id);
        return path?.length ? <Nested key={t.id} path={path} model={model} target={t} /> : null;
      })}
    </OpenMenus>
  );
}
