import {
  allow,
  arr,
  constant,
  contribute,
  deny,
  eq,
  inArray,
  int,
  json,
  method,
  nul,
  obj,
  PersonId,
  queries,
  query,
  str,
  type Ctx,
  type defineFacet,
} from '@earendil-works/pi-roam/v1';
import { PersonsRemoved } from '@earendil-works/pi-roam/v1/server';
import { ChatSections, sectionBook, sectionDraft, sectionEdit, sidebarPlugin } from './contract.ts';
import type { Book } from './placement.ts';
import { apply, KEY_LIMIT } from './section-changes.ts';
import { normalized, validName } from './names.ts';

// Only the signed-in person's own arrangement. No session enumeration or calls
// to Things: a stored key never grants access or creates a row in the tree.
const table = sidebarPlugin.table('section-layouts', {
  version: 1,
  key: ['person'],
  columns: { person: PersonId, revision: int(), book: json(sectionBook, { version: 1 }) },
});
const store = sidebarPlugin.local('section-store', {
  version: 2,
  params: {},
  members: {
    mine: queries(sectionDraft, { one: obj({ person: PersonId }) }),
    save: method(obj({ person: PersonId, draft: sectionDraft }), str()),
    change: method(obj({ person: PersonId, edit: sectionEdit }), str()),
    forget: method(obj({ persons: arr(PersonId) }), nul()),
  },
});
function validate(book: Book, previous?: Book) {
  const names = new Set<string>(),
    ids = new Set<string>(),
    seen = new Set<string>();
  for (const group of book.groups) {
    const name = normalized(group.name);
    if (!validName(group.name) && !previous?.groups.some((old) => old.id === group.id && old.name === group.name))
      return 'Enter a visible section name.';
    if (!name || group.name.trim() !== group.name || /[\p{Cc}\p{Cs}]/u.test(group.name) || names.has(name))
      return 'Choose a distinct section name.';
    if (!/^[a-z0-9-]{1,40}$/i.test(group.id) || ids.has(group.id)) return 'Invalid section.';
    names.add(name);
    ids.add(group.id);
  }
  for (const list of [book.loose, ...book.groups.map((g) => g.keys)])
    for (const key of list) {
      if (!/^[a-f0-9]{64}$/.test(key) || seen.has(key)) return 'Invalid placement.';
      if (seen.size >= KEY_LIMIT) return 'Too many saved chats.';
      seen.add(key);
    }
  return '';
}
export const serveSections: Parameters<typeof defineFacet>[0] = (host) => {
  host.serve(store, (_p, self) => {
    const rows = self.table(table);
    // Both messages end here: one revision check, one validation of the whole book, one row.
    const write = (person: PersonId, revision: number, edit: (book: Book) => Book | string, ctx: Ctx) =>
      self.tx(async (tx) => {
        const last = await tx.get(rows, { person });
        if ((last?.revision ?? 0) !== revision)
          return 'Your sections changed. Review the latest list and try again.';
        const book = edit(last?.book ?? { loose: [], groups: [] });
        if (typeof book === 'string') return book;
        const error = validate(book, last?.book);
        if (error) return error;
        tx.put(rows, { person, revision: revision + 1, book });
        return '';
      }, ctx);
    return {
      mine: self.queries(
        rows,
        { reads: ['revision', 'book'], map: ({ revision, book }) => ({ revision, book }) },
        { one: ({ person }) => query(table).where((r) => eq(r.person, person)) },
      ),
      save: ({ person, draft }, ctx) => write(person, draft.revision, () => draft.book, ctx),
      change: ({ person, edit }, ctx) =>
        write(person, edit.revision, (book) => apply(book, edit.changes), ctx),
      forget: ({ persons }, ctx) =>
        self.tx(async (tx) => {
          tx.deleteWhere(rows, (r) => inArray(r.person, persons));
          return null;
        }, ctx),
    };
  });
  contribute(host, sidebarPlugin.id('remove-sections'), (self) => {
    const local = self.get(store, {});
    self.contribute(PersonsRemoved, async (persons, ctx) => {
      if (persons.length) await local.forget({ persons: [...persons] }, ctx);
    });
  });
  host.serve(
    ChatSections,
    (_p, _caller, { person }, self) => {
      const local = self.get(store, {}),
        mine = self.liveQuery(local.mine.one, { person }, { first: 1 });
      return {
        current: self.derive(
          [mine],
          ([{ rows }]) => rows[0] ?? { revision: 0, book: { loose: [], groups: [] } },
        ),
        save: (draft, ctx) => local.save({ person, draft }, ctx),
        change: (edit, ctx) => local.change({ person, edit }, ctx),
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === 'person' ? allow({ person: p.person }) : deny('Sign in to organize chats.')),
      untraced: true,
      accepts: { 1: {} },
    },
  );
};
