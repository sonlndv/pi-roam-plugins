import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moveSavedProject } from './project-order.ts';

const here = (...ids: string[]) => ids.map((id) => ({ id }));

test('a move keeps the saved place of a project that is away', () => {
  const saved = ['a', 'archived', 'b', 'c'];
  assert.deepEqual(moveSavedProject(here('a', 'b', 'c'), saved, 'c', 'a', false), ['c', 'archived', 'a', 'b']);
  assert.deepEqual(moveSavedProject(here('a', 'b', 'new'), saved, 'new', 'a', true), ['a', 'archived', 'new', 'c', 'b']);
});

test('a move that changes nothing answers the saved list itself', () => {
  const saved = ['a', 'archived', 'b'];
  for (const [from, to, after] of [['a', 'a', true], ['a', 'gone', true], ['a', 'b', false]] as const)
    assert.equal(moveSavedProject(here('a', 'b'), saved, from, to, after), saved);
});

test('places kept for projects that are away are bounded, and none that is here is dropped', () => {
  const away = Array.from({ length: 400 }, (_, i) => `gone-${i}`);
  const next = moveSavedProject(here('a', 'b'), ['a', ...away, 'b'], 'b', 'a', false);
  assert.equal(next.length, 258);
  assert.deepEqual([next[0], next.at(-1)], ['b', 'a']);
});
