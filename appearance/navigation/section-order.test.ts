import assert from 'node:assert/strict';
import test from 'node:test';
import { moveSection } from './placement.ts';

const groups = ['one', 'two', 'three'].map((id) => ({ id, name: id, keys: [`chat-${id}`] }));
const book = { groups, loose: ['spare'] };

test('a section takes the target rank with all its members, without changing other lists', () => {
  const [one, two, three] = groups;
  const moved = moveSection(book, 'one', 'three');
  assert.deepEqual(moved.groups, [two, three, one]);
  assert.deepEqual(moved.loose, ['spare']);
  assert.deepEqual(moveSection(moved, 'one', 'two'), { groups: [one, two, three], loose: ['spare'] });
  assert.deepEqual(book.groups, [one, two, three]);
});

test('section moves ignore missing destinations, self drops and Recent Chat', () => {
  for (const id of ['gone', 'one', '']) {
    assert.equal(moveSection(book, 'one', id), book);
    assert.equal(moveSection(book, id, 'one'), book);
  }
});
