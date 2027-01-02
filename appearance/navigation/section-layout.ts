import type { PlannedZone } from './section-plan.ts';

// Pi owns each complete row, its menu and descendants. A root chat list
// also has a heading for its last zone, even when all chats are filed.
type Zone = PlannedZone & { header?: HTMLLIElement };
export type Layout = { zones: Zone[]; manual: boolean; known: Map<string, string> };
// A filtered row still belongs to its section. Restore keyboard focus there, not at Recent Chat.
export function sectionReturn(layout: Layout | undefined, id: string) {
  const owner = layout?.known.get(id);
  if (!owner) return;
  const zone = layout?.zones.find((z) => z.id === owner);
  return zone?.header?.querySelector<HTMLElement>(
    zone.folded ? 'button[aria-expanded]' : 'button[aria-haspopup]',
  );
}

export function detachChat(row: Element) {
  for (const a of ['data-chat-zone', 'data-chat-hidden', 'data-chat-drag', 'data-chat-band'])
    row.removeAttribute(a);
}
// A sorted chat can change sections without claiming a position in either list.
function dragMode(element: Element, manual: boolean, canFile: boolean) {
  const mode = manual ? 'position' : canFile ? 'file' : null;
  if (element.getAttribute('data-chat-drag') === mode) return;
  if (mode) element.setAttribute('data-chat-drag', mode);
  else element.removeAttribute('data-chat-drag');
}

export function arrangeChats(
  rows: Element[],
  layout: Layout | undefined,
  band: string,
  recent?: HTMLLIElement,
) {
  const available = new Map(rows.map((r) => [r.getAttribute('data-coding-item')!, r]));
  const result: Element[] = [];
  const canFile = !!recent && !!layout && layout.zones.length > 1;
  for (const zone of layout?.zones ?? []) {
    const header = zone.id ? zone.header : recent;
    const occupied = zone.ids.some((id) => available.has(id));
    if (header && (recent || occupied)) {
      if (header.dataset.chatBand !== band) header.dataset.chatBand = band;
      if (zone.id) header.toggleAttribute('data-chat-empty', !occupied);
      dragMode(header, zone.manual, canFile);
      result.push(header);
    }
    for (const id of zone.ids) {
      const row = available.get(id);
      if (!row) continue;
      available.delete(id);
      if (row.getAttribute('data-chat-zone') !== zone.id) row.setAttribute('data-chat-zone', zone.id);
      if (row.getAttribute('data-chat-band') !== band) row.setAttribute('data-chat-band', band);
      row.toggleAttribute('data-chat-hidden', zone.folded);
      dragMode(row, zone.manual, canFile);
      result.push(row);
    }
  }
  if (recent && !layout) {
    recent.removeAttribute('data-chat-drag');
    result.push(recent);
  }
  // Newly mounted native rows may precede the model by a frame. Never discard one.
  for (const [id, row] of available) {
    detachChat(row);
    row.toggleAttribute('data-chat-hidden', !!layout?.known.has(id));
    result.push(row);
  }
  if (recent) {
    const visible = rows.some(
      (row) => !row.hasAttribute('data-chat-hidden') && !row.getAttribute('data-chat-zone'),
    );
    recent.toggleAttribute('data-chat-empty', !visible);
  }
  return result;
}
