import assert from 'node:assert/strict';
import { test } from 'node:test';
import { slotAt } from './row-slide.ts';

// A heading and four rows of 44. The second row is carried.
const rows = [0, 44, 88, 132, 176].map((top) => ({ top, height: 44 }));
const own = rows[2];
const others = rows.filter((row) => row !== own);

test('a carried row takes a place once it has passed the middle of its neighbour', () => {
  assert.equal(slotAt(others, own, 88), 2, 'at rest it stays');
  assert.equal(slotAt(others, own, 88 + 21), 2);
  assert.equal(slotAt(others, own, 88 + 23), 3);
  assert.equal(slotAt(others, own, 88 - 21), 2);
  assert.equal(slotAt(others, own, 88 - 23), 1);
  assert.equal(slotAt(others, own, 1000), 4);
  assert.equal(slotAt(others, own, -1000), 0);
});

test('a tall section steps past a short one and back at the same point', () => {
  const tall = { top: 44, height: 200 };
  const near = [{ top: 0, height: 44 }, { top: 244, height: 44 }];
  assert.equal(slotAt(near, tall, 44 + 21), 1);
  assert.equal(slotAt(near, tall, 44 + 23), 2);
});
