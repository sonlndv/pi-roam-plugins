export type Book = {
  loose: string[];
  groups: { id: string; name: string; keys: string[] }[];
};

export function place(book: Book, key: string, group: string, before: string | null): Book {
  if (key === before) return book;
  const target = group === '' ? book.loose : book.groups.find((g) => g.id === group)?.keys;
  if (!target) return book;
  const source = book.loose.includes(key) ? book.loose : book.groups.find((g) => g.keys.includes(key))?.keys;
  if (!source) return book;

  const from = source.indexOf(key);
  let to = before === null ? target.length : target.indexOf(before);
  if (to < 0) return book;
  if (source === target && from < to) to--;
  if (source === target && from === to) return book;

  const removed = source.slice();
  removed.splice(from, 1);
  const inserted = source === target ? removed : target.slice();
  inserted.splice(to, 0, key);

  const update = (keys: string[]) => (keys === target ? inserted : keys === source ? removed : keys);
  return {
    loose: update(book.loose),
    groups: book.groups.map((g) => {
      const keys = update(g.keys);
      return keys === g.keys ? g : { ...g, keys };
    }),
  };
}

export function reconcile(book: Book, visible: readonly string[]): Book {
  const known = new Set(book.loose);
  for (const group of book.groups) {
    for (const key of group.keys) known.add(key);
  }
  const added: string[] = [];
  for (const key of visible) {
    if (known.has(key)) continue;
    known.add(key);
    added.push(key);
  }
  return added.length ? { ...book, loose: [...added, ...book.loose] } : book;
}

// A book's section names are shared, but position is meaningful only among
// rows of the same native parent and band. Other members keep their order.
export function placeInBand(book: Book, keys: ReadonlySet<string>, key: string, group: string, before: string | null) {
  if (!keys.has(key) || (before !== null && !keys.has(before))) return book;
  return place(book, key, group, before);
}

export function moveSection(book: Book, from: string, to: string): Book {
  const start = book.groups.findIndex((group) => group.id === from);
  const end = book.groups.findIndex((group) => group.id === to);
  if (start === end || start < 0 || end < 0) return book;
  const groups = book.groups.slice();
  groups.splice(start, 1);
  groups.splice(end, 0, book.groups[start]);
  return { ...book, groups };
}

/**
 * `book` within `limit` saved rows. Only what is over goes, from the end of the unfiled list, and never a row in
 * `here` or in a section. Without this a full book refuses every later move, because nothing else ever shortens it.
 */
export function fit(book: Book, limit: number, here: ReadonlySet<string>): Book {
  let over = book.groups.reduce((count, group) => count + group.keys.length, book.loose.length) - limit;
  if (over <= 0) return book;
  const loose = book.loose.toReversed().filter((key) => here.has(key) || over-- <= 0);
  return { ...book, loose: loose.reverse() };
}
