import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

/** What stands in the brackets of each :has() of a stylesheet, without its comments. */
function asked(css: string): string[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...text.matchAll(/:has\(/g)].map(({ index }) => {
    let depth = 1, end = index + 5;
    for (; depth && end < text.length; end++) depth += text[end] === '(' ? 1 : text[end] === ')' ? -1 : 0;
    return text.slice(index + 5, end - 1);
  });
}

const place = /[+~](?!=)|:(first|last|only|nth)-/;

// One such question anywhere made Safari's engine look through the chat again for each batch of older messages, and a
// flick stopped a third longer. Ask the parent what it holds, and name the place outside the :has().
test('no :has() asks for a place among neighbours', () => {
  const files = readdirSync(import.meta.dirname, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.css') && !name.includes('node_modules'));
  assert.ok(files.length > 20);
  const found = files.flatMap((name) => asked(readFileSync(`${import.meta.dirname}/${name}`, 'utf8')).filter((text) => place.test(text)).map((text) => `${name}: :has(${text.trim()})`));
  assert.deepEqual(found, []);
});

test('the check sees a place, also in brackets of its own', () => {
  assert.deepEqual(asked('a:has(> :is(b, c) + d) {} /* e:has(+ f) */ g:has([h~="i"]) {}').map((text) => place.test(text)), [true, false]);
});
