import { and, eq, forbidden, invalid, json, method, obj, queries, query, str, type FacetHost, type PiRoamPrincipal, type Static, type TableOf, type Tx } from "@earendil-works/pi-roam/v1";
import { LIVE_MAX_ITEMS, LiveAddress, LiveChanged, LiveCreate, LiveMutation, LiveReceipt, LiveSeed, LiveSnapshot } from "./live-state.ts";
import { genui } from "./plugin.ts";

const LiveRows = genui.table("live-collections", {
	version: 1,
	columns: { session: LiveAddress.session, id: str(), initial: json(LiveSeed, { version: 1 }), snapshot: json(LiveSnapshot, { version: 1 }) },
	key: ["session", "id"],
});

export const unavailable = () => forbidden("Live collection unavailable.");

export const LiveStore = genui.local("live-store", {
	version: 1,
	params: {},
	members: {
		collections: queries(LiveSnapshot, { one: obj(LiveAddress) }),
		create: method(obj({ session: LiveAddress.session, value: LiveCreate }), LiveReceipt),
		change: method(obj({ session: LiveAddress.session, value: LiveMutation }), LiveChanged),
		removeSession: method(obj({ session: LiveAddress.session })),
	},
});

export function serveLiveStore(host: FacetHost<PiRoamPrincipal>) {
	host.serve(LiveStore, (_params, self) => {
		const rows = self.table(LiveRows);
		return {
			collections: self.queries(rows, { reads: ["snapshot"], map: row => row.snapshot }, {
				one: ({ session, id }) => query(LiveRows).where(r => and(eq(r.session, session), eq(r.id, id))),
			}),
			// The ancestor LiveEdit admission may be sealed after this local call has queued.
			// Chord's local store fence can still admit then; check the original call's cancellation in the step.
			create: ({ session, value }, ctx) => self.tx(async tx => {
				tx.check(() => { if (ctx.abortSignal?.aborted) throw unavailable(); });
				return createLive(tx, rows, session, value);
			}, ctx),
			change: ({ session, value }, ctx) => self.tx(async tx => {
				tx.check(() => { if (ctx.abortSignal?.aborted) throw unavailable(); });
				return changeLive(tx, rows, session, value);
			}, ctx),
			removeSession: ({ session }, ctx) => self.tx(async tx => {
				tx.deleteWhere(rows, row => eq(row.session, session));
				return null;
			}, ctx),
		};
	});
}

async function createLive(tx: Tx, rows: TableOf<typeof LiveRows>, session: Static<typeof LiveAddress.session>, { id, initial }: Static<typeof LiveCreate>) {
	if (new Set(initial.items.map(item => item.id)).size !== initial.items.length) throw invalid("args", "Repeated Live item identity.");
	const existing = await tx.get(rows, { session, id });
	if (existing) {
		const old = existing.initial;
		if (old.title !== initial.title || old.items.length !== initial.items.length ||
			old.items.some((item, n) => item.id !== initial.items[n]?.id || item.label !== initial.items[n]?.label))
			throw invalid("args", "Live collection identity already used.");
		return { id, revision: existing.snapshot.revision };
	}
	const snapshot: LiveSnapshot = { version: 1, title: initial.title, revision: 1,
		items: initial.items.map(({ id, label }) => ({ id, label, done: false, revision: 1 })) };
	tx.put(rows, { session, id, initial, snapshot });
	return { id, revision: snapshot.revision };
}

async function changeLive(tx: Tx, rows: TableOf<typeof LiveRows>, session: Static<typeof LiveAddress.session>,
	{ id, change }: Static<typeof LiveMutation>): Promise<Static<typeof LiveChanged>> {
	const row = await tx.get(rows, { session, id });
	if (!row) throw unavailable();
	const { snapshot } = row;
	const item = snapshot.items.find(entry => entry.id === change.item);
	const { revision } = snapshot;
	if (change.kind === "add") {
		if (item) {
			if (item.label !== change.label) throw invalid("args", "Live item identity already used.");
			return { status: "unchanged", revision };
		}
		if (snapshot.items.length >= LIVE_MAX_ITEMS) throw invalid("args", "Live collection is full.");
	} else {
		if (!item || item.revision !== change.expected) return { status: "conflict", revision };
		if (item.done === change.done) return { status: "unchanged", revision };
		if (item.revision === Number.MAX_SAFE_INTEGER) throw unavailable();
	}
	if (revision === Number.MAX_SAFE_INTEGER) throw unavailable();
	const items = change.kind === "add"
		? [...snapshot.items, { id: change.item, label: change.label, done: false, revision: 1 }]
		: snapshot.items.map(entry => entry === item ? { ...entry, done: change.done, revision: entry.revision + 1 } : entry);
	tx.put(rows, { ...row, snapshot: { ...snapshot, items, revision: revision + 1 } });
	return { status: "applied", revision: revision + 1 };
}
