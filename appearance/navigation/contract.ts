import { TAG_BATCH_SIZE } from './tag-batches.ts';
import {
  arr,
  bool,
  evolve,
  int,
  method,
  nullable,
  obj,
  PersonId,
  Server,
  str,
  union,
  WorkspaceId,
} from '@earendil-works/pi-roam/v1';

import { KEY_LIMIT } from './section-changes.ts';
import { appearance as sidebarPlugin } from '../plugin.ts';
export { sidebarPlugin };
export const LIMIT = 256;
const revision = int({ min: 0 });
const id = str({ max: 40 });
const label = str({ max: 64 });
const ids = arr(id, { max: LIMIT });
const catalog = { revision, tags: arr(obj({ id, label }), { max: LIMIT }) };
const person = { hostAddress: () => Server(), admission: obj({ person: PersonId }) };
export const assign = obj({ revision, selected: ids, create: arr(label, { max: LIMIT }) });
export const edit = obj({ revision, id, label, remove: bool() });
export const Catalog = sidebarPlugin.remote('catalog', {
  version: 1,
  ...person,
  params: {},
  state: { current: obj(catalog) },
  methods: { edit: method(edit, str()) },
});
export const ProjectTags = sidebarPlugin.remote('project-tags', {
  version: 1,
  ...person,
  params: { project: WorkspaceId },
  state: { current: obj({ ...catalog, selected: ids }) },
  methods: { save: method(assign, str()) },
});

export const TagMemberships = sidebarPlugin.remote('tag-memberships', {
  version: 1,
  hostAddress: () => Server(),
  params: { projects: str({ min: 1, max: 8192 }) },
  admission: obj({ person: PersonId, projects: arr(WorkspaceId, { min: 1, max: TAG_BATCH_SIZE }) }),
  // One entry per requested ID. Null means inaccessible, not untagged.
  state: { current: obj({ revision, selected: arr(nullable(ids), { max: TAG_BATCH_SIZE }) }) },
});

// Stored keys are opaque, per-person fingerprints, not host workspace identifiers.
const keys = arr(str({ max: 64 }), { max: KEY_LIMIT });
export const sectionBook = obj({ loose: keys, groups: arr(obj({ id, name: label, keys }), { max: LIMIT }) });
export const sectionDraft = obj({ revision, book: sectionBook });
const run = union([obj({ from: id, at: int({ min: 0 }), count: int({ min: 1 }) }), obj({ keys })]);
export const sectionEdit = obj({
  revision,
  changes: obj({
    sections: nullable(arr(obj({ id, name: label }), { max: LIMIT })),
    lists: arr(obj({ id, runs: arr(run, { max: KEY_LIMIT }) }), { max: LIMIT + 1 }),
  }),
});
const ChatSectionsV1 = sidebarPlugin.remote('chat-sections', {
  version: 1,
  ...person,
  params: {},
  state: { current: sectionDraft },
  methods: { save: method(sectionDraft, str()) },
});
// Pi compares whole contracts, so a new method needs a new version. The server still accepts version 1,
// which a tab opened before the update holds until it reloads.
export const ChatSections = evolve(ChatSectionsV1, (e) => e.addMethod('change', sectionEdit, str()));
