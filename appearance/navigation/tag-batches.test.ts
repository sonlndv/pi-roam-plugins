import assert from 'node:assert/strict';
import test from 'node:test';
import { batches, joinMemberships, limitTo, parseTargets } from './tag-batches.ts';

test('batch admission rejects invalid, duplicate and oversized target vectors', () => {
  for (const text of [
    '?',
    '[]',
    '{}',
    '[null]',
    '[1]',
    '[""]',
    '["a","a"]',
    JSON.stringify(Array.from({ length: 65 }, (_, i) => String(i))),
  ]) {
    assert.equal(parseTargets(text), undefined);
  }
});

test('a revision gap, incomplete batch or withdrawn permission is not an empty result', () => {
  const ids = parseTargets('["z","a"]')!;
  const groups = batches(ids);
  assert.deepEqual(groups, batches([...ids].reverse()));
  const record = { revision: 4, tags: [{ id: 'b', label: 'Blue' }] };
  for (const snapshot of [
    undefined,
    { revision: 3, selected: [[], []] },
    { revision: 4, selected: [[]] },
    { revision: 4, selected: [null, []] },
  ]) {
    assert.equal(joinMemberships(record, groups, [snapshot]), undefined);
  }
  assert.deepEqual(
    joinMemberships(record, groups, [{ revision: 4, selected: [[], ['b']] }])?.views[0].projects,
    ['z'],
  );
});

test('an answer kept while others load covers only its own projects that are still here', () => {
  const [a, b, c] = parseTargets('["a","b","c"]')!;
  const answer = joinMemberships({ revision: 1, tags: [{ id: 'blue', label: 'Blue' }] }, batches([a, b]), [
    { revision: 1, selected: [['blue'], ['blue']] },
  ])!;
  assert.deepEqual(limitTo(answer, [b, c]), {
    projects: [b],
    views: [{ id: 'blue', label: 'Blue', projects: [b] }],
  });
});
