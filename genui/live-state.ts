import { arr, bool, int, lit, method, nul, obj, oneOf, Server, SessionId, str, union, type Static } from "@earendil-works/pi-roam/v1";
import { genui } from "./plugin.ts";

export const LIVE_MAX_ITEMS = 100;
export const LiveId = str({ pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" });
export const LiveText = str({ min: 1, max: 256 });
export const LiveRevision = int({ min: 1, max: Number.MAX_SAFE_INTEGER });
export const LiveAddress = { session: SessionId, id: LiveId };
const itemSeed = { id: LiveId, label: LiveText };
export const LiveSeed = obj({ version: lit(1), title: LiveText, items: arr(obj(itemSeed), { max: LIVE_MAX_ITEMS }) });
export const LiveCreate = obj({ id: LiveId, initial: LiveSeed });
export const LiveReceipt = obj({ id: LiveId, revision: LiveRevision });
export const LiveSnapshot = obj({ version: lit(1), title: LiveText, revision: LiveRevision,
	items: arr(obj({ ...itemSeed, done: bool(), revision: LiveRevision }), { max: LIVE_MAX_ITEMS }) });
export type LiveSnapshot = Static<typeof LiveSnapshot>;
export const LiveChange = union([
	obj({ kind: lit("add"), item: LiveId, label: LiveText }),
	obj({ kind: lit("setDone"), item: LiveId, expected: LiveRevision, done: bool() }),
]);
export const LiveMutation = obj({ id: LiveId, change: LiveChange });
export const LiveChanged = obj({ status: oneOf("applied", "unchanged", "conflict"), revision: LiveRevision });

export const LiveState = genui.remote("live-state", {
	version: 1,
	params: LiveAddress,
	hostAddress: () => Server(),
	admission: obj({}),
	state: { current: union([nul(), LiveSnapshot]), editable: bool() },
	methods: {
		snapshot: method(undefined, LiveSnapshot),
		synchronize: method(undefined, obj({ snapshot: LiveSnapshot, editable: bool() })),
	},
});

// A separate admitted reference seals mutations when Send/Configure is removed even if Read remains.
export const LiveEdit = genui.remote("live-edit", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: { create: method(LiveCreate, LiveReceipt), change: method(LiveMutation, LiveChanged) },
});
