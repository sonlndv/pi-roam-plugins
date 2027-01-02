import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fit, moveSection, place, reconcile, type Book } from './placement.ts';
import { apply, diff, KEY_LIMIT, sendBook, type Changes } from './section-changes.ts';

const hash = (n: number) => createHash('sha256').update(`synthetic ${n}`).digest('hex');
function random(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}
function randomBook(pick: (below: number) => number): Book {
  const keys = Array.from({ length: pick(60) }, (_, i) => hash(i));
  const groups = Array.from({ length: pick(6) }, (_, i) => ({
    id: `s-${i}`,
    name: `S ${i}`,
    keys: [] as string[],
  }));
  const book: Book = { loose: [], groups };
  for (const key of keys) {
    const list = pick(groups.length + 1);
    (groups[list]?.keys ?? book.loose).push(key);
  }
  return book;
}
let fresh = 1e6;
// Each edit the sidebar can make, through the functions it uses.
function edited(book: Book, pick: (below: number) => number): Book {
  const keys = [book.loose, ...book.groups.map((g) => g.keys)].flat();
  const group = book.groups[pick(book.groups.length)];
  const target = pick(2) && group ? group : { id: '', keys: book.loose };
  const before = target.keys[pick(target.keys.length + 1)] ?? null;
  const renamed = { ...group, name: `Renamed ${fresh++}` };
  switch (pick(6)) {
    case 0:
    case 1:
      return place(book, keys[pick(keys.length)] ?? '', target.id, before);
    case 2:
      return reconcile(book, [hash(fresh++), ...keys.slice(0, 3), hash(fresh++)]);
    case 3:
      return moveSection(book, group?.id ?? '', book.groups[pick(book.groups.length)]?.id ?? '');
    case 4:
      return { ...book, groups: [{ id: `n-${fresh}`, name: `New ${fresh++}`, keys: [] }, ...book.groups] };
    default:
      if (!group) return book;
      return pick(2)
        ? { ...book, groups: book.groups.map((g) => (g === group ? renamed : g)) }
        : { loose: [...book.loose, ...group.keys], groups: book.groups.filter((g) => g !== group) };
  }
}
const sections = (count: number, size: number): Book => ({
  loose: Array.from({ length: size }, (_, i) => hash(i)),
  groups: Array.from({ length: count }, (_, n) => ({
    id: `s-${n}`,
    name: `Section ${n}`,
    keys: Array.from({ length: size }, (_, i) => hash((n + 1) * size + i)),
  })),
});

test('applying a difference gives the next book, for random books and chains of edits', () => {
  for (let seed = 1; seed <= 2000; seed++) {
    const pick = random(seed);
    const book = randomBook(pick);
    let next = book;
    for (let step = pick(5); step >= 0; step--) next = edited(next, pick);
    const before = structuredClone(book);
    assert.deepEqual(apply(book, structuredClone(diff(book, next))), next, `seed ${seed}`);
    assert.deepEqual(book, before);
    const other = randomBook(pick); // not an edit at all
    assert.deepEqual(apply(book, diff(book, other)), other, `seed ${seed}`);
  }
});

test('one move or section edit stays small at 5,000 keys, also with newly seen chats', () => {
  const book = sections(19, 250);
  const bytes = (next: Book) => JSON.stringify(diff(book, next)).length;
  const moved = place(book, book.groups[3].keys[100], 's-11', book.groups[11].keys[50]);
  assert.ok(bytes(moved) < 400, `${bytes(moved)}`);
  assert.ok(bytes(place(book, book.loose[2], '', book.loose[240])) < 300);
  const reconciled = place(reconcile(book, [hash(9e6), hash(9e6 + 1)]), book.loose[9], 's-0', null);
  assert.ok(bytes(reconciled) < 500, `${bytes(reconciled)}`);
  const [gone, ...rest] = book.groups;
  assert.ok(bytes({ loose: [...book.loose, ...gone.keys], groups: rest }) < 2000);
  assert.ok(bytes(moveSection(book, 's-0', 's-9')) < 2000);
  assert.deepEqual(diff(book, book), { sections: null, lists: [] });
});

test('changes that do not fit the book are refused without touching it', () => {
  const book = sections(2, 3);
  const before = structuredClone(book);
  const bad: Changes['lists'][] = [
    [{ id: 'gone', runs: [] }],
    [{ id: '', runs: [{ from: 'gone', at: 0, count: 1 }] }],
    [{ id: '', runs: [{ from: '', at: 0, count: 4 }] }],
    [{ id: '', runs: [{ from: '', at: 3, count: 1 }] }],
    [{ id: '', runs: [{ from: '', at: Number.MAX_SAFE_INTEGER, count: 1 }] }],
    [
      { id: 's-0', runs: [] },
      { id: 's-0', runs: [] },
    ],
  ];
  for (const lists of bad) assert.equal(apply(book, { sections: null, lists }), 'Invalid placement.');
  assert.equal(apply(book, { sections: [], lists: [{ id: 's-0', runs: [] }] }), 'Invalid placement.');
  const copies = Array.from({ length: 4001 }, () => ({ from: '', at: 0, count: 3 }));
  const huge = { sections: null, lists: [{ id: '', runs: copies }] };
  assert.equal(apply(book, huge), 'Too many saved chats.');
  assert.deepEqual(book, before);
});

test('sends the changes when they are shorter, else the whole book, always with the revision read', async () => {
  const sent: unknown[] = [];
  const to = {
    save: async (draft: unknown) => (sent.push(['save', draft]), ''),
    change: async (edit: unknown) => (sent.push(['change', edit]), ''),
  };
  const empty: Book = { loose: [], groups: [] };
  const first: Book = { loose: [], groups: [{ id: 'a', name: 'A', keys: [hash(1)] }] };
  await sendBook(to, { revision: 0, book: empty }, first, undefined);
  const book = sections(2, 50);
  const next = place(book, hash(0), 's-1', null);
  await sendBook(to, { revision: 7, book }, next, undefined);
  assert.deepEqual(sent, [
    ['save', { revision: 0, book: first }],
    ['change', { revision: 7, changes: diff(book, next) }],
  ]);
});

test('a full book still takes a move, and forgets only unfiled rows that are not here', () => {
  const loose = Array.from({ length: KEY_LIMIT - 1 }, (_, i) => hash(i));
  const book: Book = { loose, groups: [{ id: 'work', name: 'Work', keys: ['filed'] }] };
  const here = new Set(['new', hash(KEY_LIMIT - 2)]);
  const next = fit(place(reconcile(book, ['new']), 'new', 'work', null), KEY_LIMIT, here);
  assert.deepEqual(next.groups[0].keys, ['filed', 'new']);
  // The last row is here, so the one before it goes.
  assert.deepEqual(next.loose, loose.filter((key) => key !== hash(KEY_LIMIT - 3)));
  assert.equal(fit(book, KEY_LIMIT, here), book, 'a book with room is left as it is');
  const filed: Book = { loose: [], groups: [{ id: 'work', name: 'Work', keys: ['a', 'b', 'c'] }] };
  assert.deepEqual(fit(filed, 2, new Set()), filed, 'a section never loses a row');
});
