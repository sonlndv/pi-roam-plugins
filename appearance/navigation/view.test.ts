import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choose, projectsFor, reconcile } from './project-filter.ts';
import { canMove, projectView } from './order.ts';

const projects = ['a', 'b', 'c', 'd'];
const tags = [
  { id: 'red', projects: ['a', 'b', 'b', 'withdrawn'] },
  { id: 'blue', projects: ['b', 'c', 'withdrawn'] },
];

test('any selected tag matches; overlapping and withdrawn assignments do not inflate counts', () => {
  const view = projectsFor(projects, tags, ['red', 'blue']);
  assert.deepEqual(view.matches, new Set(['a', 'b', 'c']));
  assert.deepEqual(view.counts, new Map([['red', 2], ['blue', 2]]));
  assert.equal(view.total, 4);
  assert.equal(view.untagged, 1);
  assert.deepEqual(projectsFor(projects, tags, 'untagged').matches, new Set(['d']));
  assert.deepEqual(projectsFor(projects, tags, []).matches, new Set(projects));
});

test('choosing tags toggles membership; Untagged is exclusive and All clears', () => {
  assert.deepEqual(choose(['red'], 'blue'), ['red', 'blue']);
  assert.deepEqual(choose(['red', 'blue'], 'red'), ['blue']);
  assert.equal(choose(['red'], 'untagged'), 'untagged');
  assert.deepEqual(choose('untagged', 'red'), ['red']);
  assert.deepEqual(choose('untagged', 'untagged'), []);
  assert.deepEqual(choose(['red'], ''), []);
});

test('reconcile removes withdrawn tag IDs and preserves Untagged', () => {
  assert.deepEqual(reconcile(['blue', 'withdrawn', 'red'], tags), ['blue', 'red']);
  assert.deepEqual(reconcile(['withdrawn'], tags), []);
  assert.equal(reconcile('untagged', tags), 'untagged');
});

test('pins stay first in manual order; recent ties preserve manual order', () => {
  const rows = ['Zulu', 'Beta', 'Able', 'Alpha', 'Echo', 'Delta', 'Gamma']
    .map((name) => ({ id: name, name }));
  const pins = new Set(['Able', 'Zulu']);
  const times = new Map([['Beta', 5], ['Alpha', 5], ['Gamma', 9], ['Able', 10]]);
  assert.deepEqual(projectView(rows, pins, 'manual').map(({ id }) => id),
    ['Zulu', 'Able', 'Beta', 'Alpha', 'Echo', 'Delta', 'Gamma']);
  assert.deepEqual(projectView(rows, pins, 'recent', times).map(({ id }) => id),
    ['Zulu', 'Able', 'Gamma', 'Beta', 'Alpha', 'Echo', 'Delta']);
});

test('automatic sorting still leaves the pinned band manually orderable except during filtering', () => {
  assert.equal(canMove('alpha', false, true), true);
  assert.equal(canMove('recent', false, false), false);
  assert.equal(canMove('alpha', true, true), false);
});

test('First tag reads each unpinned project once and preserves numeric and stable ordering', () => {
  const rows = ['Pin Z', 'Pin A', 'Shared', 'Shared', 'Zulu', 'Able', 'Untagged B', 'Untagged A'].map(
    (name, index) => ({ id: String(index), name }),
  );
  const reads = new Map<string, number>();
  const tags = new (class extends Map<string, readonly string[]> {
    override get(id: string) {
      reads.set(id, (reads.get(id) ?? 0) + 1);
      return super.get(id);
    }
  })([
    ['2', ['Tag 10', 'Tag 2']],
    ['3', ['tag 2']],
    ['4', ['Tag 10']],
    ['5', ['Tag 10']],
    ['6', []],
  ]);
  const sorted = projectView(rows, new Set(['0', '1']), 'tag', undefined, tags);
  assert.deepEqual(sorted.map(({ id }) => id), ['0', '1', '2', '3', '5', '4', '7', '6']);
  assert.deepEqual(reads, new Map(rows.slice(2).map(({ id }) => [id, 1])));
});
