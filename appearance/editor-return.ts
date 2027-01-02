import { plugin, usePageSlot, useScreenId } from '@earendil-works/pi-roam/v1/web';
import { useLayoutEffect, useRef } from 'react';

type EditorOrigin = { screen: string; key: string; url: string };

type Entry = { key: string; url: string | null; sameDocument: boolean; index: number };
type HistoryNavigation = {
  currentEntry: Entry | null;
  entries: () => readonly Entry[];
  traverseTo: (key: string) => { finished: Promise<unknown> };
};

function browserNavigation() {
  return (window as Window & { navigation?: HistoryNavigation }).navigation;
}

function captureEditorOrigin(screen: string, href: string): EditorOrigin | null {
  const entry = browserNavigation()?.currentEntry;
  const url = new URL(href, location.href).href;
  return entry?.url === url ? { screen, key: entry.key, url } : null;
}

function returnToEditorOrigin(
  origin: EditorOrigin | null,
  screen: string,
  trying: boolean,
  close: () => void,
) {
  const nav = browserNavigation();
  const current = nav?.currentEntry;
  const target =
    origin?.screen === screen ? nav?.entries().find((entry) => entry.key === origin.key) : undefined;
  if (
    !nav ||
    !current ||
    !target?.sameDocument ||
    target.url !== origin?.url ||
    (current.index - target.index !== (trying ? 2 : 1) &&
      !(current.index === target.index + 2 && nav.entries()[target.index + 1]?.url === current.url))
  ) {
    close();
    return;
  }
  const stillHere = () => nav.currentEntry?.key === current.key;
  try {
    void nav.traverseTo(target.key).finished.catch((error: unknown) => {
      if (stillHere() && !(error instanceof DOMException && error.name === 'AbortError')) close();
    });
  } catch {
    if (stillHere()) close();
  }
}

const preferenceReturn = plugin('son.appearance').pageSlot<(EditorOrigin & { entered: boolean }) | null>(
  'preference-return',
  { initial: null },
);

export function usePreferenceReturn(href: string, visible = true) {
  const screen = useScreenId();
  const [origin, setOrigin] = usePageSlot(preferenceReturn);
  const opener = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!visible || !origin?.entered || origin.screen !== screen || origin.url !== location.href) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const row = opener.current?.closest<HTMLButtonElement>('button');
        const focused = document.activeElement;
        const defaultFocus =
          focused === document.body ||
          !focused?.checkVisibility() ||
          focused === row?.closest('[role=dialog]') ||
          focused?.matches('[data-me-section], [data-account], main');
        if (row?.checkVisibility() && !row.disabled && defaultFocus) row.focus({ preventScroll: true });
        setOrigin((current) => (current === origin ? null : current));
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [origin, screen, setOrigin, visible]);
  return {
    opener,
    remember() {
      const entry = captureEditorOrigin(screen, href);
      setOrigin(entry && { ...entry, entered: false });
    },
  };
}

export function useAppearanceClose(trying: boolean, close: () => void) {
  const screen = useScreenId();
  const [origin, setOrigin] = usePageSlot(preferenceReturn);
  useLayoutEffect(() => {
    if (origin?.screen === screen && !origin.entered) {
      setOrigin((entry) => (entry === origin ? { ...origin, entered: true } : entry));
    }
  }, [origin, screen, setOrigin]);
  return () => returnToEditorOrigin(origin, screen, trying, close);
}

export function editorScroll(target: HTMLElement | null) {
  const host = target?.closest<HTMLElement>('[data-standalone-appearance]');
  const content = host?.querySelector<HTMLElement>('[data-editor-scroll]');
  return content && getComputedStyle(content).overflowY === 'auto' ? content : host;
}

// Pi assigns initial focus after mounting the sheet portal. Give it that
// turn, but never override a choice the user has already made elsewhere.
export function focusSheetButton(button: HTMLButtonElement | null, settled?: (canFocus: boolean) => void) {
  if (!button) return;
  const sheet = button.closest('[data-sheet-frame]');
  // A remount after Try can focus the frame's Close *after* a caller has
  // focused a control. Remember that explicit destination for this mount.
  let chosen: HTMLElement | undefined;
  function remember(event: Event) {
    const node = event.target;
    if (node instanceof HTMLElement && node !== sheet && !node.matches('[data-sheet-close]')) chosen = node;
  }
  sheet?.addEventListener('focusin', remember);
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      sheet?.removeEventListener('focusin', remember);
      const active = document.activeElement;
      // Swapping content inside the same native frame can focus Pi's
      // command root, rather than the frame itself, on both open and Back.
      const canFocus =
        active === document.body ||
        active === sheet ||
        active === button ||
        !!active?.matches('main[data-command-scope="main"]') ||
        !!(active?.matches('[data-sheet-close]') && sheet?.contains(active));
      const target = chosen?.isConnected ? chosen : button;
      settled?.(canFocus && target === button);
      if (!canFocus) return;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });
  return () => {
    cancelAnimationFrame(frame);
    sheet?.removeEventListener('focusin', remember);
  };
}
