import { afterEach, beforeEach, expect, test } from "vitest";
import {
	BACKGROUND_CONTEXT as context,
	createHost,
	defineFacet,
	openStore,
	Server,
	sqliteBackend,
} from "@earendil-works/pi-roam/v1";
import { callerKey, openNodeSqliteDatabase } from "@earendil-works/pi-roam/v1/server";
import { PrivateState } from "../v2/storage.ts";
import { servePrivateState } from "../v2/storage-server.ts";

// A real Pi host and Chord store, with no links to the running installation.
let host, store;
beforeEach(async () => {
	store = await openStore(sqliteBackend(await openNodeSqliteDatabase(":memory:")), context);
	host = createHost({ address: Server(), principal: { kind: "server" }, principalKey: callerKey, store });
	const loaded = await host.load([{ name: "son.genui", facet: defineFacet(servePrivateState) }], context);
	expect(loaded.failed).toEqual([]);
});
afterEach(async () => {
	await host.close(context);
	await store.close(context);
});

const desktop = { kind: "person", person: "anna", signIn: "desktop", name: "A" };
const phone = { ...desktop, signIn: "phone" };
const guest = { ...desktop, person: "bea", signIn: "guest" };
const read = (principal, key) => as(principal, key, (ref) => ref.current.value);
const save = (principal, key, value, revision = 0) =>
	as(principal, key, (ref, ctx) => ref.save({ value, revision }, ctx));
function as(principal, key, run) {
	return host.root(
		async (ctx) => {
			const ref = await ctx.get(PrivateState, { key });
			(await ref.current.watch(ctx)).start(async () => {});
			return run(ref, ctx);
		},
		context,
		{ principal },
	);
}

test("a second sign-in resumes a private round and view library; another participant cannot", async () => {
	const draft = '{"note":"still deciding"}';
	const library = '{"Q2":"amount"}';
	await save(desktop, "round:1", draft);
	await save(desktop, "library", library);
	expect((await read(phone, "round:1")).value).toBe(draft);
	expect((await read(phone, "library")).value).toBe(library);
	expect((await read(guest, "round:1")).value).toBeNull();
	expect((await read(guest, "library")).value).toBeNull();
});

test("a stale save cannot overwrite a newer draft; retrying an accepted write is idempotent", async () => {
	expect(await save(desktop, "round", "{}")).toBe(1);
	expect(await save(phone, "round", '{"note":"phone"}', 1)).toBe(2);
	expect(await save(phone, "round", '{"note":"phone"}', 1)).toBe(2);
	expect(await save(desktop, "round", '{"note":"desktop"}', 1)).toBe(0);
	expect((await read(desktop, "round")).value).toBe('{"note":"phone"}');
});

test("workers, forged identity fields, invalid JSON and oversized drafts cannot write", async () => {
	await expect(read({ kind: "worker", session: "s" }, "round")).rejects.toThrow();
	await expect(
		as(guest, "round", (ref, ctx) => ref.save({ revision: 0, value: "{}", person: "anna" }, ctx)),
	).rejects.toThrow();
	await expect(save(guest, "round", '"' + "a".repeat(140000) + '"')).rejects.toThrow();
	await expect(save(guest, "round", "not JSON")).rejects.toThrow();
	expect((await read(desktop, "round")).value).toBeNull();
	expect((await read(guest, "round")).value).toBeNull();
});

test("open cards follow the same person’s commits without publishing updates to other readers", async () => {
	await as(guest, "round", (guestCard) =>
		as(phone, "round", async (phoneCard) => {
			await save(desktop, "round", '{"q":"yes"}');
			await expect.poll(() => phoneCard.current.value.value).toBe('{"q":"yes"}');
			await save(guest, "round", '{"q":"no"}');
			await expect.poll(() => guestCard.current.value.value).toBe('{"q":"no"}');
			expect(phoneCard.current.value.value).toBe('{"q":"yes"}');
		}),
	);
});

test("a combined draft never inherits another conversation, a standalone reply or a Saved view", async () => {
	const { answerRecordKey } = await import("../v2/native.tsx");
	const { readRound, readFields } = await import("../v2/round.ts");
	const target = { session: "s", conversation: "3" };
	const key = answerRecordKey(target, "a:1");
	const legacy = [
		{ fields: { "note:Q1": "still deciding" }, revision: 0 },
		{ fields: {}, revision: 0, pending: { id: "retry", text: "Report\nQ1: Yes" } },
		{ fields: {}, revision: 0, sent: { id: "old", text: "Report\nQ1: No" } },
	];
	const block = (index) => JSON.stringify(["v2", "s", "3", "a:1", index]);
	for (const [i, record] of legacy.entries()) await save(desktop, block(i), JSON.stringify(record));
	await save(desktop, "v2:views", '{"Invoices":"weekly"}');
	expect((await read(phone, key)).value).toBeNull();
	const draft = JSON.stringify({ fields: { "choice:Q1": "Pass" }, revision: 0 });
	expect(await save(phone, key, draft)).toBe(1);
	expect((await read(desktop, key)).value).toBe(draft);
	for (const [i, record] of legacy.entries()) expect(readRound((await read(phone, block(i))).value)).toEqual(record);
	expect(readFields(JSON.parse((await read(phone, "v2:views")).value))).toEqual({ Invoices: "weekly" });
	for (const other of [
		answerRecordKey({ ...target, session: "other" }, "a:1"),
		answerRecordKey({ ...target, conversation: "4" }, "a:1"),
		answerRecordKey(target, "a:2"),
	]) expect((await read(phone, other)).value).toBeNull();
});
