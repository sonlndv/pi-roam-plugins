// Pi dismisses the row sheet and anything above it after an action returns.
// Let that history entry close before opening our own. Desktop actions run immediately.
export function afterRowSheet(
  rail: HTMLElement,
  action: 'project-order' | 'create-section' | 'move-section',
  open: () => void,
) {
  const sheet = rail.ownerDocument
    .querySelector(`[data-coding-menu-sheet] [data-coding-action="son.appearance.${action}"]`)
    ?.closest('[data-coding-menu-sheet]');
  if (!sheet) {
    open();
    return;
  }
  const drawer = rail.closest('[data-coding-drawer-kept]');
  const observer = new MutationObserver(() => {
    if (sheet.isConnected) return;
    observer.disconnect();
    if (rail.isConnected && (!drawer || drawer.hasAttribute('data-coding-drawer'))) open();
  });
  for (let parent = sheet.parentElement; parent; parent = parent.parentElement) {
    observer.observe(parent, { childList: true });
  }
  return observer;
}
