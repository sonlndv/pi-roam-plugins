// The drawer and rail header are siblings. Its native foot owns the
// sheet close callback, including on hosts that move Inbox to the phone bar.
const drawerClose = new WeakMap<Element, () => void>();
export function bindDrawerClose(foot: HTMLElement | null, close: () => void) {
  const drawer = foot?.closest('[data-coding-drawer-kept]');
  if (!drawer) return;
  drawerClose.set(drawer, close);
  return () => { drawerClose.delete(drawer); };
}

export function closeRailDrawer(button: HTMLElement) {
  const drawer = button.closest('[data-coding-drawer-kept]');
  if (drawer) drawerClose.get(drawer)?.();
}
