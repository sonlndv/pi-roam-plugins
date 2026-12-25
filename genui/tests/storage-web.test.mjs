import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";
import { usePrivateState } from "../v2/storage-web.ts";

// Only Pi's page boundary is simulated: supply a held snapshot and control the
// replies, including the interval when Pi has published a write but not replied.
const page = vi.hoisted(() => ({ slots: new Map(), hold: undefined }));
vi.mock("@earendil-works/pi-roam/v1/web", () => ({
	plugin: () => ({ pageSlot: (_name, options) => options }),
	useHeld: () => page.hold,
	useHost: () => page,
	useAction: () => ({
		overlap: async (call) => {
			try {
				return { kind: "done", value: await call({}) };
			} catch {
				return { kind: "failed", error: "link lost" };
			}
		},
	}),
	slotOf: (_, slot, part) => ({
		read: () => page.slots.get(part) ?? slot.initial,
		set: (value) => page.slots.set(part, value),
		remove: () => page.slots.delete(part),
	}),
	usePageSlot: (slot, part) => [page.slots.get(part) ?? slot.initial],
}));
function render(key = "round") {
	let state;
	function Card() {
		state = usePrivateState(key);
		return null;
	}
	renderToStaticMarkup(createElement(Card));
	return state;
}
function publish(value = null, revision = 0, person = "anna") {
	page.hold = { kind: "ready", held: { data: { current: { value, revision, person } }, plain: { save } } };
}
const save = vi.fn();
beforeEach(() => {
	save.mockReset();
	page.slots.clear();
	publish();
});

test("rapid edits share the pending draft across mounts and save only the latest after acknowledgement", async () => {
	const first = Promise.withResolvers();
	const last = Promise.withResolvers();
	save.mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
	const card = render();
	expect(card.ready).toBe(true);
	card.save("1");
	card.save("2");
	card.save("3");
	publish("1", 1);
	expect(render().value).toBe("3");
	expect(render("library").value).not.toBe("3");
	expect(save).toHaveBeenCalledTimes(1);
	first.resolve(1);
	await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
	expect(save.mock.calls[1][0]).toEqual({ value: "3", revision: 1 });
	publish("3", 2);
	last.resolve(2);
	await vi.waitFor(() => expect(render().status).toBe(""));
	publish("4", 3);
	expect(render().value).toBe("4");
});

test("a rejected write preserves the last edit only for the admitted person, then allows retry", async () => {
	save.mockRejectedValueOnce(new Error("link lost")).mockResolvedValueOnce(1);
	render().save("1");
	render().save("2");
	await new Promise((resolve) => setImmediate(resolve));
	expect(render().status).toMatch(/not synced/i);
	expect(render().value).toBe("2");
	publish(null, 0, "bea");
	expect(render().value).toBeNull();
	publish();
	render().save("2");
	await vi.waitFor(() => expect(render().status).toEqual(""));
	expect(save.mock.calls[1][0]).toEqual({ revision: 0, value: "2" });
});

test("concurrent changes keep the local version visible without replacing the remote version", async () => {
	save.mockResolvedValueOnce(0);
	render().save("1");
	publish("2", 1);
	await new Promise((resolve) => setImmediate(resolve));
	expect(render().value).toBe("1");
	expect(render().status).toMatch(/another device/);
	expect(save).toHaveBeenCalledTimes(1);
});

test("until a private hold is available, show neither stale content nor editable empty state", () => {
	page.hold = { kind: "unavailable" };
	const card = render();
	expect(card.ready).toBe(false);
	expect(card.status).toMatch(/unavailable/i);
	expect(card.value).toBeNull();
	card.save("1");
	publish();
	expect(render().value).toBeNull();
	expect(save).not.toHaveBeenCalled();
});

test("oversized edits remain recoverable here and are not sent until reduced", async () => {
	const large = JSON.stringify("a".repeat(140000));
	render().save(large);
	expect(save).not.toHaveBeenCalled();
	expect(render().value).toBe(large);
	expect(render().status).toMatch(/too large/i);
	save.mockResolvedValueOnce(1);
	render().save("{}");
	expect(save).toHaveBeenCalledTimes(1);
	await vi.waitFor(() => expect(render().status).toBe(""));
});
test("delivery writes use the acknowledged revision and stop on conflict", async () => {
	save.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
	const commit = render().committer();
	await commit(null, "1");
	await expect(commit("1", "2")).rejects.toThrow(/changed/i);
	expect(save.mock.calls[1][0]).toEqual({ revision: 1, value: "2" });
});

test("an edit racing a reservation remains visible and blocks the stale send", async () => {
	const { deliver, readRound } = await import("../v2/round.ts");
	const { lessons } = await import("./connected-reply.mjs");
	const saved = JSON.stringify({ revision: 0, fields: { "choice:Q1": "Pass" } });
	const local = JSON.stringify({ revision: 0, fields: { "choice:Q1": "Decide later" } });
	publish(saved, 4);
	const reservation = Promise.withResolvers();
	save.mockReturnValueOnce(reservation.promise).mockResolvedValueOnce(0);
	const send = vi.fn();
	const attempt = deliver(lessons, saved, render().committer(), send);
	render().save(local);
	const reserved = save.mock.calls[0][0].value;
	publish(reserved, 5);
	reservation.resolve(5);
	await expect(attempt).rejects.toThrow(/sync|changed/);
	expect(send).not.toHaveBeenCalled();
	expect(readRound(reserved).pending.text).toBe("Lesson plans\nQ1: Pass");
	await vi.waitFor(() => expect(render().status).toMatch(/not synced/i));
	expect(render().value).toBe(local);
});

test("typing updates the shared preview immediately and syncs once after 700 ms quiet", async () => {
	vi.useFakeTimers();
	try {
		save.mockResolvedValue(1);
		render().save("first", "typing");
		await vi.advanceTimersByTimeAsync(500);
		render().save("latest", "typing");
		expect(render()).toMatchObject({ value: "latest", status: "", unsynced: true });
		await vi.advanceTimersByTimeAsync(699);
		expect(save).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(save.mock.calls.map(([value]) => value)).toEqual([{ value: "latest", revision: 0 }]);
		expect(render().unsynced).toBe(false);
	} finally {
		vi.useRealTimers();
	}
});

test("blur flushes immediately, and Send waits for that exact draft before reserving", async () => {
	const ack = Promise.withResolvers();
	save.mockReturnValueOnce(ack.promise).mockResolvedValueOnce(2);
	render().save("my note", "typing");
	const sync = render().flush();
	const sending = render().committer()("my note", "reserved");
	await Promise.resolve();
	expect(save.mock.calls.map(([value]) => value)).toEqual([{ value: "my note", revision: 0 }]);
	ack.resolve(1);
	await sync;
	await sending;
	expect(save.mock.calls[1][0]).toEqual({ value: "reserved", revision: 1 });
});

test("Send can flush typing without blur but never reserves a draft that failed to sync", async () => {
	save.mockRejectedValueOnce(new Error("offline"));
	render().save("preserve this", "typing");
	await expect(render().committer()("preserve this", "reserved")).rejects.toThrow(/did not sync/);
	expect(save.mock.calls.map(([value]) => value)).toEqual([{ value: "preserve this", revision: 0 }]);
	expect(render()).toMatchObject({ value: "preserve this", unsynced: true, status: expect.stringMatching(/not synced/i) });
});
