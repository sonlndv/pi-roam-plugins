import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// The rules of docs/colors-2027/README.md, on the values themselves. What is painted is measured by `scripts/bench colors`.
type Mode = 'light' | 'dark';
const css = readFileSync(join(import.meta.dirname, 'appearance.css'), 'utf8');
const channels = (hex: string) => {
  const long = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join('') : hex.slice(1);
  return [0, 2, 4].map((i) => parseInt(long.slice(i, i + 2), 16));
};
const linear = (hex: string) =>
  channels(hex).map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
const dot = (row: number[], v: number[]) => row.reduce((sum, k, i) => sum + k * v[i]!, 0);
/** WCAG 2.2 contrast. */
const contrast = (a: string, b: string) => {
  const [x, y] = [a, b].map((c) => dot([0.2126, 0.7152, 0.0722], linear(c))).sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};
const oklab = (hex: string) => {
  const v = linear(hex);
  const lms = [
    [0.4122214708, 0.5363325363, 0.0514459929],
    [0.2119034982, 0.6806995451, 0.1073969566],
    [0.0883024619, 0.2817188376, 0.6299787005],
  ].map((r) => Math.cbrt(dot(r, v)));
  return [
    [0.2104542553, 0.793617785, -0.0040720468],
    [1.9779984951, -2.428592205, 0.4505937099],
    [0.0259040371, 0.7827717662, -0.808675766],
  ].map((r) => dot(r, lms));
};
/** Distance in Oklab. CSS Color 4 takes 0.02 as the least a person can see. */
const apart = (a: string, b: string) => Math.hypot(...oklab(a).map((x, i) => x - oklab(b)[i]!));

const value = (block: string, name: string, mode: Mode) => {
  const found = new RegExp(`--son-appearance-${name}: (?:light-dark\\((#\\w+), ?(#\\w+)\\)|(#\\w+))`).exec(
    block,
  );
  return found ? (found[3] ?? found[mode === 'light' ? 1 : 2]) : undefined;
};
const block = (selector: string) => {
  const from = css.indexOf(selector);
  assert.ok(from >= 0, `no ${selector}`);
  return css.slice(from, css.indexOf('}', from));
};
const plain = block(':root[data-son-appearance], [data-son-appearance-swatch] {');
const themes: Record<string, string> = { Continuity: plain };
for (const name of ['bloom', 'moss', 'tide', 'ember', 'iris'])
  themes[name] = block(`[data-son-appearance-palette="${name}"]`);
const picked: Record<string, string> = {};
for (const name of ['teal', 'cobalt', 'plum', 'red'])
  picked[name] = block(`[data-son-appearance-accent="${name}"]`);
const accents = (mode: Mode) =>
  Object.entries({ ...themes, ...picked }).map(
    ([name, from]) => [name, value(from, 'accent', mode)!] as const,
  );
const alike = (list: readonly (readonly [string, string])[], least: number) =>
  list.flatMap(([a, x], i) =>
    list
      .slice(i + 1)
      .filter(([, y]) => apart(x, y) < least)
      .map(([b]) => `${a} / ${b}`),
  );

for (const mode of ['light', 'dark'] as const) {
  test(`${mode}: every accent can be read as a word on every theme`, () => {
    const faint = Object.entries(themes)
      .flatMap(([theme, from]) =>
        ['canvas', 'surface'].flatMap((ground) =>
          accents(mode).map(
            ([name, c]) =>
              [`${name} on ${theme} ${ground}`, contrast(c, value(from, ground, mode)!)] as const,
          ),
        ),
      )
      .filter(([, c]) => c < 4.5);
    assert.deepEqual(faint, []);
  });
}

test('a button can be found on its page and its label can be read, in both modes', () => {
  for (const [name, from] of Object.entries({ ...themes, ...picked }))
    for (const mode of ['light', 'dark'] as const) {
      assert.equal(value(from, 'fill', mode), undefined, `${name} has one color for buttons and links`);
      const fill = value(from, 'accent', mode)!;
      assert.ok(
        contrast(fill, value(themes[name] ?? plain, 'canvas', mode)!) >= 3,
        `${name} ${mode} on its page`,
      );
      assert.ok(contrast(fill, mode === 'light' ? '#ffffff' : '#07121f') >= 4.5, `${name} ${mode} label`);
    }
});

test('two accents a person can choose between do not look the same', () => {
  for (const mode of ['light', 'dark'] as const) assert.deepEqual(alike(accents(mode), 0.05), []);
});

test('these checks catch a faint word and two accents that are nearly one', () => {
  assert.ok(contrast('#919498', '#fafbfc') < 4.5);
  assert.deepEqual(
    alike(
      [
        ['one', '#176343'],
        ['other', '#196545'],
        ['far', '#9b225b'],
      ],
      0.03,
    ),
    ['one / other'],
  );
});
