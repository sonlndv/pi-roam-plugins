import { usePreference } from '@earendil-works/pi-roam/v1/web/preferences';
import { Theme } from '@earendil-works/pi-roam/v1/web/chrome';
import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { same } from './looks.ts';
import { THEMES, defaults, type Look, type Selection, type Sizes } from './plugin.ts';

export type Mode = 'light' | 'dark';

function subscribe(notify: () => void) {
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}

function useMode(): Mode {
  const [mode] = usePreference(Theme);
  const dark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  return mode === 'system' ? (dark ? 'dark' : 'light') : mode;
}

const lookOf = ({ palette, reading, syntax, ui, code, accent }: Selection): Look => ({
  palette,
  reading,
  syntax,
  ui,
  code,
  accent,
});
const sizesOf = ({ chat, uiSize, codeSize }: Selection): Sizes => ({ chat, uiSize, codeSize });

/** `base` is the saved selection the draft started from. */
export function useDraft(initial: Selection, base: Selection, current: Selection) {
  const [look, setLook] = useState(() => lookOf(initial));
  const [sizes, setSizes] = useState(() => sizesOf(initial));
  const [reviewed, review] = useState(base);
  const [mode, setMode] = useState<Mode>();
  const [showSaved, compare] = useState(false);
  const native = useMode();
  const value = useMemo(() => ({ ...look, ...sizes }), [look, sizes]);

  // Follow a save made elsewhere only while nothing is edited. An edited draft stays as the person left it.
  useLayoutEffect(() => {
    if (current === reviewed || !same(value, reviewed)) return;
    setLook(lookOf(current));
    setSizes(sizesOf(current));
    review(current);
  }, [current]);

  function change(delta: Partial<Look>) {
    compare(false);
    setLook((previous) => ({ ...previous, ...delta }));
  }
  function resetTypography() {
    change({ ui: 'default', reading: 'default', code: 'default' });
    setSizes(defaults);
  }
  return {
    value,
    reviewed,
    review,
    theme: value.palette === 'signature' ? ('default' as const) : value.palette,
    selectTheme(key: (typeof THEMES)[number]) {
      change({ palette: key === 'default' && current.palette === 'signature' ? 'signature' : key });
    },
    change,
    resetTypography,
    sizes,
    resize(update: Parameters<typeof setSizes>[0]) {
      compare(false);
      setSizes(update);
    },
    mode: mode ?? native,
    setMode,
    native,
    showSaved: showSaved && !same(value, current),
    compare,
  };
}

export type Draft = ReturnType<typeof useDraft>;
