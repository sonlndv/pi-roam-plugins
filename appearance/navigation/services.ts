// A single version for a person's catalog and all assignments. Only the admitted
// workspace’s own selection is returned; no target IDs travel with the catalog.
import {
  allow,
  arr,
  constant,
  contribute,
  defineFacet,
  deny,
  eq,
  int,
  inArray,
  json,
  method,
  nul,
  obj,
  PersonId,
  queries,
  query,
  str,
  type Static,
  uuidv7,
  WorkspaceId,
} from '@earendil-works/pi-roam/v1';
import {
  callerOfPrincipal,
  givesTo,
  PersonsRemoved,
  WorkspaceKindOf,
} from '@earendil-works/pi-roam/v1/server';
import { Project } from '@earendil-works/pi-roam/v1/coding';
import { assign, Catalog, edit, LIMIT, ProjectTags, TagMemberships, sidebarPlugin } from './contract.ts';
import { parseTargets } from './tag-batches.ts';
import { normalized, reserved, validName } from './names.ts';

const definitions = arr(obj({ id: str(), label: str(), projects: arr(WorkspaceId) }), { max: LIMIT });
const record = obj({ revision: int(), tags: definitions });
type Tags = Static<typeof definitions>;
const empty = { revision: 0, tags: [] };
const Books = sidebarPlugin.table('tags', {
  version: 1,
  key: ['person'],
  columns: { person: PersonId, revision: int(), tags: json(definitions, { version: 1 }) },
});
const Bookshelf = sidebarPlugin.local('books', {
  version: 1,
  params: {},
  members: {
    mine: queries(record, { one: obj({ person: PersonId }) }),
    assign: method(obj({ person: PersonId, project: WorkspaceId, draft: assign }), str()),
    edit: method(obj({ person: PersonId, draft: edit }), str()),
    forget: method(obj({ persons: arr(PersonId) }), nul()),
  },
});

function check(tags: Tags) {
  if (tags.length > LIMIT) return `You can have up to ${LIMIT} tags.`;
  const names = new Set<string>();
  let size = 0;
  for (const tag of tags) {
    const name = normalized(tag.label);
    if (!name || tag.label.length > 64 || reserved(name) || /[\p{Cc}\p{Cs}]/u.test(tag.label))
      return 'Enter a different tag name.';
    if (names.has(name)) return 'That tag already exists.';
    names.add(name);
    size += tag.projects.length;
  }
  if (size > 12000) return 'Remove some assignments before adding more.';
  return '';
}
function create(label: string, projects: WorkspaceId[]) {
  return { id: uuidv7(), label: label.trim(), projects };
}
function editCatalog(tags: Tags, { id, label, remove }: Static<typeof edit>) {
  if (!remove && !validName(label)) return 'Enter a visible tag name.';
  if (!id && !remove) return [...tags, create(label, [])];
  if (!tags.some((t) => t.id === id)) return 'That tag no longer exists.';
  return remove
    ? tags.filter((t) => t.id !== id)
    : tags.map((t) => (t.id === id ? { ...t, label: label.trim() } : t));
}
function assignProject(tags: Tags, project: WorkspaceId, { selected, create: names }: Static<typeof assign>) {
  if (!names.every(validName)) return 'Enter a visible tag name.';
  const wanted = new Set(selected);
  if (wanted.size !== selected.length || tags.filter((t) => wanted.has(t.id)).length !== wanted.size)
    return 'Review the selected tags.';
  const result = tags.map((t) => {
    const projects = t.projects.filter((p) => p !== project);
    if (wanted.has(t.id)) projects.push(project);
    return { ...t, projects };
  });
  return [...result, ...names.map((name) => create(name, [project]))];
}

function readable(kind: string | null, present: boolean) {
  return present && kind === Project.name;
}

export const serveNavigation: Parameters<typeof defineFacet>[0] = (host) => {
  host.serve(Bookshelf, (_params, store) => {
    const rows = store.table(Books);
    function change(
      person: PersonId,
      revision: number,
      update: (tags: Tags) => Tags | string,
      ctx: import('@earendil-works/pi-roam/v1').Context,
    ) {
      return store.tx(async (tx) => {
        const before = (await tx.get(rows, { person })) ?? empty;
        if (before.revision !== revision)
          return 'Your tags changed. Review the latest version before saving.';
        const tags = update(before.tags);
        if (typeof tags === 'string') return tags;
        const error = check(tags);
        if (error) return error;
        tx.put(rows, { person, revision: revision + 1, tags });
        return '';
      }, ctx);
    }
    return {
      mine: store.queries(
        rows,
        { reads: ['revision', 'tags'], map: ({ revision, tags }) => ({ revision, tags }) },
        { one: ({ person }) => query(Books).where((row) => eq(row.person, person)) },
      ),
      edit: ({ person, draft }, ctx) =>
        change(person, draft.revision, (tags) => editCatalog(tags, draft), ctx),
      assign: ({ person, project, draft }, ctx) =>
        change(person, draft.revision, (tags) => assignProject(tags, project, draft), ctx),
      forget: ({ persons }, ctx) =>
        store.tx(async (tx) => {
          tx.deleteWhere(rows, (r) => inArray(r.person, persons));
          return null;
        }, ctx),
    };
  });
  contribute(host, sidebarPlugin.id('private-records'), (self) => {
    const store = self.get(Bookshelf, {});
    self.contribute(PersonsRemoved, async (persons, ctx) => {
      if (persons.length) await store.forget({ persons: [...persons] }, ctx);
    });
  });
  const labels = (tags: Tags) => tags.map(({ id, label }) => ({ id, label }));
  host.serve(
    Catalog,
    (_p, _caller, { person }, self) => {
      const store = self.get(Bookshelf, {});
      const mine = self.liveQuery(store.mine.one, { person }, { first: 1 });
      return {
        current: self.derive([mine], ([{ rows }]) => {
          const { revision, tags } = rows[0] ?? empty;
          return { revision, tags: labels(tags) };
        }),
        edit: (draft, ctx) => store.edit({ person, draft }, ctx),
      };
    },
    {
      admit: (_, p) =>
        constant(p.kind === 'person' ? allow({ person: p.person }) : deny('A person is required.')),
    },
  );
  host.serve(
    TagMemberships,
    (_, principal, { person, projects }, self) => {
      const store = self.get(Bookshelf, {});
      const mine = self.liveQuery(store.mine.one, { person }, { first: 1 });
      const caller = callerOfPrincipal(principal);
      const access = projects.map((workspace) => {
        const grants = givesTo(self, workspace, caller);
        const kind = self.get(WorkspaceKindOf, { workspace }).kind;
        return self.derive([grants, kind], ([answers, place]) =>
          readable(place, answers[workspace]?.ticks.includes('present') === true),
        );
      });
      return {
        current: self.derive([mine, ...access], ([{ rows }, ...allowed]) => {
          const { revision, tags } = rows[0] ?? empty;
          const index = new Map<WorkspaceId, string[]>();
          for (const [i, id] of projects.entries()) if (allowed[i]) index.set(id, []);
          for (const tag of tags) {
            for (const id of tag.projects) index.get(id)?.push(tag.id);
          }
          return { revision, selected: projects.map((id) => index.get(id) ?? null) };
        }),
      };
    },
    {
      admit: ({ projects }, p) => {
        const ids = parseTargets(projects);
        return constant(
          p.kind === 'person' && ids
            ? allow({ person: p.person, projects: ids })
            : deny('Invalid tag request.'),
        );
      },
    },
  );
  host.serve(
    ProjectTags,
    ({ project }, _principal, { person }, self) => {
      const store = self.get(Bookshelf, {});
      const mine = self.liveQuery(store.mine.one, { person }, { first: 1 });
      return {
        current: self.derive([mine], ([{ rows }]) => {
          const { revision, tags } = rows[0] ?? empty;
          return {
            revision,
            tags: labels(tags),
            selected: tags.filter((t) => t.projects.includes(project)).map((t) => t.id),
          };
        }),
        save: (draft, ctx) => store.assign({ person, project, draft }, ctx),
      };
    },
    {
      admit: ({ project }, principal, self) => {
        const unavailable = deny('Workspace unavailable');
        if (principal.kind !== 'person') return constant(unavailable);
        const access = givesTo(self, project, callerOfPrincipal(principal));
        const kind = self.get(WorkspaceKindOf, { workspace: project }).kind;
        return self.derive([access, kind], ([answers, place]) =>
          readable(place, answers[project]?.ticks.includes('present') === true)
            ? allow({ person: principal.person })
            : unavailable,
        );
      },
    },
  );
};
