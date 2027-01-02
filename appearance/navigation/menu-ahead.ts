// A row's menu reads the row's rights only once it is open, so it is drawn empty first and grows when they arrive.
// Ask when the pointer or the focus reaches its button, as Pi does for a row's link, and tell the phone's sheet how many
// rows to leave room for should the answer still be on its way.
import { MyMarks, Workspace, type WorkspaceId } from '@earendil-works/pi-roam/v1';
import type { PreHold } from '@earendil-works/pi-roam/v1/web';

const INFO = ['info'] as const;
const NOTHING = [] as const;

export type MenuAhead = {
  readonly preHold: PreHold;
  /** Where the chat or project `id` sits, from the rail's root down. */
  readonly pathOf: (id: string) => readonly WorkspaceId[] | undefined;
  /** How many rows its menu will have. */
  readonly rowsOf: (id: string) => number;
};

export function mountMenuAhead(rail: HTMLElement, ahead: () => MenuAhead) {
  const room = new CSSStyleSheet();
  let rows = 0;
  const reserve = (next: number) => {
    if (next === rows) return;
    rows = next;
    // Only the sheet's own style changes: a property on the root would restyle the whole page under the finger.
    room.replaceSync(rows ? `[data-coding-menu-sheet] { --son-menu-rows: ${rows}; }` : '');
  };
  const reach = ({ type, target }: Event) => {
    if (!(target instanceof Element)) return;
    // A right click or a long press opens the menu from anywhere in the row.
    const from = type === 'contextmenu' ? target : target.closest('[data-coding-more]');
    const row = from?.closest<HTMLElement>('[data-coding-item], [data-coding-pinned-item]');
    if (!from) return;
    const id = row?.dataset.codingItem ?? row?.dataset.codingPinnedItem;
    const { preHold, pathOf, rowsOf } = ahead();
    const path = id && pathOf(id);
    // Any other row keeps the usual room.
    if (!path) return reserve(0);
    const parent = path.at(-1);
    preHold(Workspace, { workspace: id as WorkspaceId }, INFO);
    if (parent) preHold(Workspace, { workspace: parent }, INFO);
    preHold(MyMarks, {}, NOTHING);
    reserve(rowsOf(id));
  };
  const events = ['pointerover', 'pointerdown', 'focusin', 'contextmenu'] as const;
  document.adoptedStyleSheets.push(room);
  for (const type of events) rail.addEventListener(type, reach, { capture: true, passive: true });
  return () => {
    for (const type of events) rail.removeEventListener(type, reach, { capture: true });
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== room);
  };
}
