import { arr, int, method, nullable, obj, oneOf, opt, Server, SessionId, str, TypedPath, type Static } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { DisplayIntent, MediaEnd } from "./media-display.ts";
export { MediaEnd } from "./media-display.ts";
import { MediaKind, MediaReference } from "./media.ts";
import { genui } from "./plugin.ts";

const request = { id: MediaReference, conversation: ConversationKey, kind: MediaKind };
const query = { ...request, machine: MachineId };
const version = int({ min: 0, max: Number.MAX_SAFE_INTEGER });
export const MediaQuery = obj(query);
export type MediaQuery = Static<typeof MediaQuery>;
export const MediaGrant = obj({
	id: MediaReference, machine: MachineId, scope: oneOf("file", "folder"), path: TypedPath, until: nullable(int({ min: 0 })),
});
export type MediaGrant = Static<typeof MediaGrant>;
export const MediaInspection = obj({
	status: oneOf("pending", "denied", "used", "active", "expired", "revoked"), version, grant: opt(MediaGrant), file: opt(TypedPath),
});
export type MediaInspection = Static<typeof MediaInspection>;
const selection = { file: TypedPath, folder: opt(TypedPath) };
export const MediaReview = obj({ reviewId: MediaReference, ...selection, covered: opt(MediaGrant) });
export type MediaReview = Static<typeof MediaReview>;
export const MediaIssue = obj({ url: str(), version, file: TypedPath, grant: opt(MediaGrant) });
export type MediaIssue = Static<typeof MediaIssue>;

// The worker cannot supply a target, a reader or a decision.
export const RegisterMediaRequest = genui.remote("register-media-request", {
	version: 1, params: { workspace: SessionId }, hostAddress: () => Server(), admission: obj({}), state: {},
	methods: { register: method(obj(request), MediaReference) },
});

// One private watch per reader and session, including grants on machines no longer selected.
// Only issue/reopen return personal transfer URLs. Never put them in watched state.
export const MediaPermissions = genui.remote("media-permissions", {
	version: 2, params: { workspace: SessionId }, hostAddress: () => Server(), admission: obj({}),
	state: { current: obj({ revision: version, grants: arr(MediaGrant) }) },
	methods: {
		sync: method(obj({}), obj({ now: int({ min: 0 }), revision: version })),
		readFolders: method(MediaQuery, arr(TypedPath)),
		inspect: method(MediaQuery, MediaInspection),
		prepare: method(obj({ ...query, version, ...selection }), MediaReview),
		issue: method(obj({ reviewId: MediaReference, mode: oneOf("once", "session", "reuse"), end: opt(MediaEnd), display: DisplayIntent }), MediaIssue),
		deny: method(obj({ ...query, version })),
		revoke: method(obj({ grantId: MediaReference })),
		reopen: method(obj({ ...query, display: DisplayIntent }), MediaIssue),
	},
});
