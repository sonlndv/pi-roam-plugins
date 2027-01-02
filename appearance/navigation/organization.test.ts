import assert from 'node:assert/strict';
import test from 'node:test';
import { organizationMask, rowBand } from './project-filter.ts';
import { placeInBand } from './placement.ts';
import { projectView } from './order.ts';

const rows = [
  { id: 'work', path: ['pi', 'work'] },
  { id: 'child', path: ['pi', 'work', 'child'] },
  { id: 'sibling', path: ['pi', 'work', 'sibling'] },
  { id: 'nested', path: ['pi', 'work', 'nested'] },
  { id: 'deep', path: ['pi', 'work', 'nested', 'deep'] },
  { id: 'loose', path: ['pi', 'loose'] },
  { id: 'visible-below-inert', path: ['pi', 'unreadable', 'visible-below-inert'] },
];
const ids = (value: Set<string>) => [...value].sort();

test('individual workspace match retains only its native path, not siblings', () => {
  assert.deepEqual(ids(organizationMask(rows, new Set(['deep']), new Set())), ['deep','nested','pi','work']);
  assert.deepEqual(ids(organizationMask(rows, new Set(['loose']), new Set())), ['loose','pi']);
});
test('matching workspaces and unchanged workspace pins carry descendants', () => {
  assert.deepEqual(ids(organizationMask(rows, new Set(['work']), new Set())), ['child','deep','nested','pi','sibling','work']);
  assert.deepEqual(ids(organizationMask(rows, new Set(), new Set(['work']))), ['child','deep','nested','pi','sibling','work']);
  assert.deepEqual(ids(organizationMask(rows, new Set(['visible-below-inert']), new Set())), ['pi','unreadable','visible-below-inert']);
});
test('workspace and session bands are distinct and include real immediate parent', () => {
  assert.notEqual(rowBand(rows[0].path, 'place'), rowBand(rows[5].path, 'session'));
  assert.notEqual(rowBand(rows[1].path, 'session'), rowBand(rows[4].path, 'session'));
  assert.equal(rowBand(rows[1].path, 'session'), rowBand(rows[2].path, 'session'));
});
test('section transition cannot move another band’s entries or place before an alien row', () => {
  const book = { loose: ['alien-1', 's1', 's2', 'alien-2'], groups: [{id:'g',name:'G',keys:['a','foreign','b']}] };
  const local = new Set(['s1','s2','a','b']);
  assert.equal(placeInBand(book, local, 'foreign', 'g', null), book);
  assert.equal(placeInBand(book, local, 's2', 'g', 'foreign'), book);
  const next = placeInBand(book, local, 's2', 'g', 'b');
  assert.deepEqual(next.loose, ['alien-1','s1','alien-2']);
  assert.deepEqual(next.groups[0].keys, ['a','foreign','s2','b']);
});
test('tag sort uses the first sorted tag, then title, puts untagged last and preserves pins', () => {
  const input = [
    {id:'z', name:'Z'}, {id:'u', name:'A'}, {id:'a', name:'A'}, {id:'m', name:'M'}, {id:'p',name:'P'},
  ];
  const tags = new Map([['z',['Beta','Alpha']],['a',['alpha']],['m',['Beta']],['p',['Zeta']]]);
  assert.deepEqual(projectView(input, new Set(['p']), 'tag', undefined, tags).map(r=>r.id), ['p','a','z','m','u']);
});
