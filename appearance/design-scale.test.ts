import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

// The scales of docs/design-arena/RECORD.md. A new value is a decision: use a step, or write down why not.
const root = import.meta.dirname;
const rules = globSync('**/*.css', { cwd: root })
  .filter((file) => !file.startsWith('fonts'))
  .flatMap((file) =>
    readFileSync(join(root, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\/|@font-face\s*{[^}]*}/g, '')
      .split(/[;{}]/)
      .map((rule) => ({ file, rule: rule.trim() })),
  );
const values = (property: RegExp) =>
  rules.flatMap(({ file, rule }) => {
    const found = property.exec(rule);
    return found ? [{ file, value: rule.slice(found[0].length).trim() }] : [];
  });

test('text has three weights: read, label, heading', () => {
  const odd = values(/^font-weight:/).filter(({ value }) => !/^(400|500|600|inherit)$/.test(value));
  assert.deepEqual(odd, []);
});

test('a corner is for a press or for a surface; only marks smaller than a word have their own', () => {
  const step = /^(var\(--son-(action|popup)-radius\)|var\(--composer-radius\)|0|50%|inherit|[1-4]px)$/;
  // A file name in a sentence is a pill of half a line. The theme pictures are drawings of a small window.
  const drawn = new Set(['conversation.css .625rem', 'gallery.module.css 6px']);
  const odd = values(/^border(-[a-z]+)*-radius:/)
    .flatMap(({ file, value }) => value.split(/ (?![^(]*\))/).map((part) => ({ file, value: part })))
    .filter(({ file, value }) => !step.test(value) && !drawn.has(`${file} ${value}`));
  assert.deepEqual(odd, []);
  const roles = readFileSync(join(root, 'roles.css'), 'utf8');
  const size = (name: string) => Number(new RegExp(`--son-${name}-radius: (\\d+)px`).exec(roles)?.[1]);
  assert.equal(size('popup') - size('action'), 4, 'a surface keeps 4px round what is pressed, so the corners nest');
});
