import {
  arr,
  bool,
  int,
  method,
  obj,
  PersonId,
  plugin,
  Server,
  str,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";

export const sidebarPlugin = plugin("son.sidebar");
export const LIMIT = 256;
const revision = int({ min: 0 });
const id = str({ max: 40 });
const label = str({ max: 64 });
const ids = arr(id, { max: LIMIT });
const catalog = { revision, tags: arr(obj({ id, label }), { max: LIMIT }) };
const person = { hostAddress: () => Server(), admission: obj({ person: PersonId }) };
export const assign = obj({ revision, selected: ids, create: arr(label, { max: LIMIT }) });
export const edit = obj({ revision, id, label, remove: bool() });
export const Catalog = sidebarPlugin.remote("catalog", {
  version: 1,
  ...person,
  params: {},
  state: { current: obj(catalog) },
  methods: { edit: method(edit, str()) },
});
export const ProjectTags = sidebarPlugin.remote("project-tags", {
  version: 1,
  ...person,
  params: { project: WorkspaceId },
  state: { current: obj({ ...catalog, selected: ids }) },
  methods: { save: method(assign, str()) },
});
