import { defaults, type Look, type Selection } from './plugin.ts';

export const looks = {
  default: { name: 'Continuity' },
  signature: { name: 'Continuity' },
  bloom: { name: 'Bloom' },
  moss: { name: 'Moss' },
  tide: { name: 'Tide' },
  ember: { name: 'Ember' },
  iris: { name: 'Iris' },
} as const;

export const labels = {
  reading: {
    default: 'Native',
    ui: 'Follow interface',
    serif: 'Niphra Serif',
    geist: 'Geist',
    system: 'System',
    calibri: 'Calibri (if installed)',
  },
  syntax: { default: 'Follow theme', contrast: 'High contrast' },
  ui: { default: 'Niphra Sans', geist: 'Geist', system: 'System', calibri: 'Calibri (if installed)' },
  code: { default: 'Niphra Mono', 'geist-mono': 'Geist Mono', 'system-mono': 'System mono' },
  accent: { default: 'Automatic', teal: 'Teal', cobalt: 'Cobalt', plum: 'Plum', red: 'OLED Red' },
};

export const stock: Selection = {
  palette: 'default',
  ui: 'default',
  code: 'default',
  accent: 'default',
  reading: 'default',
  syntax: 'default',
  ...defaults,
};

export function sameLook(a: Look, b: Look) {
  return (
    a.palette === b.palette &&
    a.ui === b.ui &&
    a.code === b.code &&
    a.accent === b.accent &&
    a.reading === b.reading &&
    a.syntax === b.syntax
  );
}

export function same(a: Selection, b: Selection) {
  return sameLook(a, b) && a.chat === b.chat && a.uiSize === b.uiSize && a.codeSize === b.codeSize;
}

export function isPreset(item: Look) {
  return (
    item.ui === 'default' &&
    item.code === 'default' &&
    item.accent === 'default' &&
    item.reading === 'default' &&
    item.syntax === 'default'
  );
}

export function nameOf(item: Look) {
  return looks[item.palette].name + (isPreset(item) ? '' : ' · Custom');
}

export function changes(saved: Selection, draft: Selection) {
  const notes = [];
  if (saved.palette !== draft.palette) notes.push(`${looks[draft.palette].name} colors`);
  if (saved.accent !== draft.accent) notes.push(labels.accent[draft.accent]);
  if (saved.reading !== draft.reading) notes.push(`${labels.reading[draft.reading]} reading`);
  if (saved.syntax !== draft.syntax) notes.push(`${labels.syntax[draft.syntax]} syntax`);
  if (saved.ui !== draft.ui) notes.push(`${labels.ui[draft.ui]} text`);
  if (saved.code !== draft.code) notes.push(`${labels.code[draft.code]} code`);
  for (const [key, label] of [
    ['chat', 'Chat'],
    ['uiSize', 'Interface'],
    ['codeSize', 'Code'],
  ] as const) {
    if (saved[key] !== draft[key]) notes.push(`${label} ${saved[key]} → ${draft[key]}\u00a0px`);
  }
  return notes.join(' · ');
}
