import { type Context, invalid, type JsonValue, type Preference } from '@earendil-works/pi-roam/v1';
import { messages, readPreferenceValue } from '@earendil-works/pi-roam/v1/preferences';
import { useCallback, useMemo } from 'react';
import { stock } from './looks.ts';
import { useMine } from './mine.ts';
import {
  Active,
  CodeFont,
  displayed,
  InterfaceFont,
  Palette,
  storedSelection,
  type Selection,
} from './plugin.ts';

function useRead<T extends JsonValue>(preference: Preference<T>) {
  const hold = useMine(preference.name);
  if (hold.kind !== 'ready') return { kind: hold.kind };
  if (hold.held.data.current.version !== preference.version) return { kind: 'incompatible' as const };
  return { kind: 'ready' as const, value: readPreferenceValue(preference, hold.held.data.current) };
}

/** Save only complete selections. Even Roam Default must supersede legacy values. */
export function useSave() {
  const hold = useMine(Active.name);
  const set =
    hold.kind === 'ready' && hold.held.data.current.version === Active.version
      ? hold.held.plain.set
      : undefined;
  return useCallback(
    async (value: Selection, ctx: Context) => {
      if (!set)
        throw invalid('args', 'preferences: not connected', { message: messages.message('saveFailed') });
      await set({ version: Active.version, value: storedSelection(value) }, ctx);
    },
    [set],
  );
}

/** Until the first Apply we need all three legacy values. Never mistake loading for stock. */
export function useAppearanceRead() {
  const profile = useRead(Active);
  const colors = useRead(Palette);
  const family = useRead(InterfaceFont);
  const mono = useRead(CodeFont);
  const active = profile.value,
    palette = colors.value,
    ui = family.value,
    code = mono.value;
  const selection = useMemo<Selection | undefined>(() => {
    if (active !== null) return active && displayed(active);
    if (palette === undefined || ui === undefined || code === undefined) return undefined;
    if (palette === 'default' && ui === 'default' && code === 'default') return stock;
    // Before sizes were saved, customized profiles used a 14 px chat.
    return { ...stock, chat: 14, ui, code, reading: 'ui' };
  }, [active, palette, ui, code]);
  const reads = active === null ? [colors, family, mono] : [profile];
  const error = reads.find((read) => read.kind !== 'ready' && read.kind !== 'loading')?.kind;
  return { selection, error };
}

export function useCurrent() {
  return useAppearanceRead().selection;
}
