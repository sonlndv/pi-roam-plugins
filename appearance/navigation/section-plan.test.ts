import assert from 'node:assert/strict';
import test from 'node:test';
import { planSections, defaults } from './section-plan.ts';

const row = (id: string, band: string, unread = false) => ({ id, band, name: id, unread });
const book = {
  loose: ['other', 'b', 'a'],
  groups: [
    { id: 'blue', name: 'Blue', keys: ['nested', 'c', 'pinned', 'd'] },
    { id: 'empty', name: 'Empty', keys: ['inaccessible'] },
  ],
};
const rows = [
  row('a', 'recent'),
  row('b', 'recent', true),
  row('d', 'recent', true),
  row('c', 'recent'),
  row('new', 'recent'),
  row('nested', 'child'),
  row('pinned', 'work'),
  row('other', 'work'),
];
const input = {
  rows,
  book,
  keys: new Map(rows.map(({ id }) => [id, id])),
  views: {},
  pins: new Set(['pinned']),
  recent: 'recent',
  workspaceBand: 'work',
  sort: 'manual' as const,
  folds: ['blue', 'child:blue'],
};
test('manual unfiled order starts with newcomers, keeps native parents and ignores pinned workspaces', () => {
  const { layouts } = planSections(input);
  assert.deepEqual(
    layouts.get('recent')?.zones.map((z) => z.ids),
    [['c', 'd'], [], ['new', 'b', 'a']],
  );
  assert.equal(layouts.get('recent')?.manual, true);
  assert.equal(layouts.get('recent')?.zones[0].folded, true);
  assert.deepEqual(
    layouts.get('child')?.zones.map((z) => z.ids),
    [['nested'], []],
  );
  assert.equal(layouts.get('child')?.zones[0].folded, true);
  assert.equal(layouts.has('work'), false);
});
test('workspace tag filters never change session placement, folds or manual controls', () => {
  const before = structuredClone(input);
  const { layouts } = planSections({ ...input, items: new Set(['d']) });
  assert.deepEqual(
    layouts.get('recent')?.zones.map((z) => z.ids),
    [['c', 'd'], [], ['new', 'b', 'a']],
  );
  assert.equal(layouts.get('recent')?.zones[0].folded, true);
  assert.equal(layouts.get('recent')?.manual, true);
  assert.deepEqual(
    layouts.get('child')?.zones.map((z) => z.ids),
    [['nested'], []],
  );
  assert.deepEqual(input, before);
});
test('Recent Chat cannot pull filed rows into its unread filter or disable sibling ordering', () => {
  const { layouts } = planSections({ ...input, views: { '': { sort: 'recent', filter: 'unread' } } });
  const zones = layouts.get('recent')!.zones;
  assert.deepEqual(
    zones.map((z) => z.ids),
    [['c', 'd'], [], ['b']],
  );
  assert.deepEqual(
    zones.map((z) => z.manual),
    [true, true, false],
  );
  assert.equal(layouts.get('child')?.manual, true);
});

test('a filtered section stays reachable, even with no matches; no leaks into Recent Chat', () => {
  const views = { blue: { ...defaults, filter: 'unread' as const } };
  const plan = (list: typeof rows) => planSections({ ...input, rows: list, views }).layouts.get('recent')!;
  assert.deepEqual(
    plan(rows).zones.map((z) => z.ids),
    [['d'], [], ['new', 'b', 'a']],
  );
  const empty = plan(rows.map((r) => ({ ...r, unread: false })));
  assert.deepEqual(
    empty.zones.map((z) => z.ids),
    [[], [], ['new', 'b', 'a']],
  );
  assert.deepEqual(
    empty.zones.map((z) => z.manual),
    [false, true, true],
  );
  assert.equal(empty.zones[0].folded, true);
  assert.ok(empty.known.has('c'));
});

test('equal names keep manual rank; independent Recent sorts follow native order', () => {
  const same = rows.map((row) => ({ ...row, name: 'Standup' }));
  const plan = (sort: 'name' | 'recent') =>
    planSections({
      ...input,
      rows: same,
      views: { blue: { ...defaults, sort }, '': { ...defaults, sort: 'name' } },
    })
      .layouts.get('recent')!
      .zones.map((z) => z.ids);
  assert.deepEqual(plan('name'), [['c', 'd'], [], ['new', 'b', 'a']]);
  assert.deepEqual(plan('recent'), [['d', 'c'], [], ['new', 'b', 'a']]);
});

test('matching workspace sections unfold temporarily; unrelated session sections stay folded', () => {
  const tagged = {
    ...input,
    rows: [...rows, row('c1', 'work'), row('c2', 'work')],
    keys: new Map([...input.keys, ['c1', 'key1'], ['c2', 'key2']]),
    book: { ...book, groups: [{ ...book.groups[0], keys: ['key1', 'key2', 'd'] }] },
    folds: ['work:blue', 'blue'],
  };
  const { layouts } = planSections({ ...tagged, items: new Set(['c1']) });
  assert.deepEqual(layouts.get('work')?.zones[0], { id: 'blue', ids: ['c1'], folded: false, manual: false });
  assert.equal(layouts.get('recent')?.zones[0].folded, true);
  assert.equal(planSections(tagged).layouts.get('work')?.zones[0].folded, true);
});
