import { expect, test } from "vitest";
import { sessionOf, uniqueTarget, inQueue } from "../v2/target.ts";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";

test("a stale or second composer cannot redirect a card", () => {
	const where = { session: "s", conversation: "3" };
	const anchor = {
		closest: (selector) =>
			selector === "[data-transcript]" ? { dataset: { transcript: "3" } } : { dataset: { codingSession: "s" } },
	};
	expect(sessionOf(anchor)).toEqual(where);
	const nested = {
		closest: (selector) => selector === "[data-transcript-session]"
			? { dataset: { transcriptSession: "other" } }
			: anchor.closest(selector),
	};
	expect(sessionOf(nested)).toBeUndefined();
	const target = { where };
	expect(uniqueTarget([target], where)).toBe(target);
	expect(uniqueTarget([target, { where }], where)).toBeUndefined();
	expect(uniqueTarget([target], { ...where, conversation: "4" })).toBeUndefined();
	expect(uniqueTarget([target], { ...where, session: "s2" })).toBeUndefined();
});
test("show a queued answer only for the matching author and follow-up", () => {
	const input = inputDraft({ kind: "person", person: "a", name: "A" }, "Report\nQ1: Yes", []);
	const view = { docs: { "pi.inbox": { items: [{ ...input, mode: "followUp" }] } } };
	expect(inQueue(view, "a", "Report\nQ1: Yes")).toBe(true);
	expect(inQueue(view, "b", "Report\nQ1: Yes")).toBe(false);
	expect(inQueue(view, "a", "Report\nQ1: No")).toBe(false);
});

test("native decision presents kept answers, editing, delivery and a locked summary", async () => {
	const { renderToStaticMarkup } = await import("react-dom/server");
	const { createElement } = await import("react");
	const { Panel } = await import("../v2/panel.tsx");
	const spec = {
		kind: "decision",
		title: "Report",
		questions: [{ id: "Q1", prompt: "Monthly?", options: [{ label: "Yes" }, { label: "No" }], recommended: "Yes" }],
	};
	function render(patch, queued = false) {
		return renderToStaticMarkup(
			createElement(Panel, {
				spec,
				round: { revision: 0, fields: {}, ...patch },
				queued,
				save: () => {},
				submit: () => {},
				status: "",
				library: {},
				saveView: () => {},
			}),
		);
	}
	const ready = render({});
	expect(ready).toMatch(/<input[^>]*checked=""[^>]*value="Yes"/);
	expect(ready).toContain("1 selected");
	expect(ready).toContain("Review reply");
	expect(ready).not.toContain("Q1: Yes");
	const deferred = render({ fields: { "choice:Q1": "Decide later" } });
	expect(deferred).toContain("1 deferred");
	expect(deferred).not.toContain("unanswered");
	expect(deferred).not.toContain("0 unresolved");
	const summary = render({ sent: { id: "1", text: "Report\nQ1: Yes" } });
	expect(summary).toContain("Revise");
	expect(summary).not.toContain("Review reply");
	expect(summary).toContain("Q1: Yes");
	const envelope = { id: "1", text: "Report\nQ1: Yes" };
	expect(render({ sent: envelope }, true)).toContain("Matching follow-up queued");
	const uncertain = render({ pending: envelope }, true);
	expect(uncertain).toContain("Delivery unconfirmed");
	expect(uncertain).not.toMatch(/Submitted to Pi|queued/i);
	expect(summary).not.toContain("Edit &amp; submit");
	expect(render({ pending: { id: "1", text: "Report\nQ1: Yes" } })).toContain("Retry");
});

test("a combined reply never crosses a switch or a loss of send permission while reserving", async () => {
	const { deliverTo } = await import("../v2/target.ts");
	const { lessons } = await import("./connected-reply.mjs");
	const { readRound } = await import("../v2/round.ts");
	const draft = JSON.stringify({ revision: 0, fields: { "choice:Q1": "Pass" } });
	const target = { session: "s", conversation: "3" };
	for (const interrupt of [
		(route) => (route.permitted = false),
		(route) => (route.snippet.isConnected = false),
		(route) => route.composers.clear(),
		(route) => route.composers.add({ where: target }),
		(_, dataset) => (dataset.transcript = "4"),
		(_, dataset) => (dataset.codingSession = "other"),
		(_, dataset) => (dataset.transcriptSession = "other"),
	]) {
		const dataset = { transcript: "3", codingSession: "s" };
		const route = {
			snippet: { isConnected: true, closest: () => ({ dataset }) },
			composers: new Set([{ where: target }]),
			target,
			permitted: true,
		};
		let db = draft;
		let reservations = 0;
		const sent = [];
		const attempt = () => deliverTo(route, lessons, db, async (before, after) => {
			expect(db).toBe(before);
			db = after;
			reservations++;
			interrupt(route, dataset);
		}, async (message) => sent.push(message));
		await expect(attempt()).rejects.toThrow(/conversation|permission/);
		expect(readRound(db).pending.text).toBe("Lesson plans\nQ1: Pass");
		await expect(attempt()).rejects.toThrow(/conversation|permission/);
		expect(reservations).toBe(1);
		expect(sent).toEqual([]);
	}
});

test("retry must still hold permission and all original mixed anchors after the compare-and-swap", async () => {
	const { deliverTo } = await import("../v2/target.ts");
	const target = { session: "s", conversation: "3" };
	const saved = JSON.stringify({ revision: 0, fields: {}, pending: { id: "reserved", text: "Original" } });
	const anchor = () => ({ isConnected: true, closest: () => ({ dataset: { transcript: "3", codingSession: "s" } }) });
	for (const revoke of [route => route.permitted = false, route => route.snippets[0].isConnected = false]) {
		const snippet = anchor();
		const route = { target, snippet, snippets: [anchor(), snippet], composers: new Set([{ where: target }]), permitted: true };
		const sent = [];
		await expect(deliverTo(route, { kind: "mixed", parts: [] }, saved, async (before, after) => {
			expect(before).toBe(saved);
			expect(after).toBe(saved);
			revoke(route);
		}, async message => sent.push(message))).rejects.toThrow(/conversation|permission/);
		expect(sent).toEqual([]);
	}
});
