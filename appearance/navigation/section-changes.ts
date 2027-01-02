import type { Book } from './placement.ts';

// How one book becomes the next. A changed list is written as runs copied from the book the
// client read, plus keys that book does not hold. Positions are valid only at that revision.
export type Run = { from: string; at: number; count: number } | { keys: string[] };
export type Changes = {
  /** Every section in its new order, or null when no section was added, removed, renamed or moved. */
  sections: { id: string; name: string }[] | null;
  /** Changed lists only. The empty ID is the loose list, as in `place`. */
  lists: { id: string; runs: Run[] }[];
};

export const KEY_LIMIT = 12000;
const listsOf = (book: Book) =>
  new Map([['', book.loose], ...book.groups.map((g) => [g.id, g.keys] as const)]);

type Places = Map<string, { from: string; at: number }>;
function runsOf(keys: string[], old: Map<string, string[]>, places: Places) {
  const runs: Run[] = [];
  for (let i = 0; i < keys.length; ) {
    const place = places.get(keys[i]);
    if (place) {
      const source = old.get(place.from)!;
      let count = 1;
      while (i + count < keys.length && source[place.at + count] === keys[i + count]) count++;
      runs.push({ ...place, count });
      i += count;
      continue;
    }
    const start = i;
    while (i < keys.length && !places.has(keys[i])) i++;
    runs.push({ keys: keys.slice(start, i) });
  }
  return runs;
}

export function diff(book: Book, next: Book): Changes {
  const old = listsOf(book);
  const places: Places = new Map();
  for (const [from, keys] of old) keys.forEach((key, at) => places.set(key, { from, at }));
  const lists: Changes['lists'] = [];
  for (const [id, keys] of listsOf(next)) {
    const before = old.get(id) ?? [];
    const same = keys.length === before.length && keys.every((key, i) => key === before[i]);
    if (same) continue;
    lists.push({ id, runs: runsOf(keys, old, places) });
  }
  const unmoved =
    next.groups.length === book.groups.length &&
    next.groups.every((g, i) => g.id === book.groups[i].id && g.name === book.groups[i].name);
  return { sections: unmoved ? null : next.groups.map(({ id, name }) => ({ id, name })), lists };
}

/** The next book, or why these changes cannot apply to this one. The caller still validates the result. */
export function apply(book: Book, { sections, lists }: Changes): Book | string {
  const old = listsOf(book);
  const headers = sections ?? book.groups;
  const known = new Set(['', ...headers.map(({ id }) => id)]);
  const edited = new Map<string, string[]>();
  let room = KEY_LIMIT; // a few short runs could otherwise ask for a very large book
  for (const { id, runs } of lists) {
    if (!known.has(id) || edited.has(id)) return 'Invalid placement.';
    const parts: string[][] = [];
    for (const run of runs) {
      const source = 'keys' in run ? run.keys : old.get(run.from);
      if (!source || (!('keys' in run) && run.at + run.count > source.length)) return 'Invalid placement.';
      const part = 'keys' in run ? source : source.slice(run.at, run.at + run.count);
      room -= part.length;
      if (room < 0) return 'Too many saved chats.';
      parts.push(part);
    }
    edited.set(id, parts.flat());
  }
  return {
    loose: edited.get('') ?? book.loose,
    groups: headers.map(({ id, name }) => ({ id, name, keys: edited.get(id) ?? old.get(id) ?? [] })),
  };
}

type Sections<C> = {
  save: (draft: { revision: number; book: Book }, ctx: C) => Promise<string>;
  change: (edit: { revision: number; changes: Changes }, ctx: C) => Promise<string>;
};
/** Sends whichever is shorter: what changed since `read`, or the whole next book. */
export function sendBook<C>(to: Sections<C>, read: { revision: number; book: Book }, book: Book, ctx: C) {
  const { revision } = read;
  const changes = diff(read.book, book);
  return JSON.stringify(changes).length < JSON.stringify(book).length
    ? to.change({ revision, changes }, ctx)
    : to.save({ revision, book }, ctx);
}
