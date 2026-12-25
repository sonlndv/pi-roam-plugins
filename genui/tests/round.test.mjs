import { test, expect } from "vitest";
import { readRound, preview, deliver, revise } from "../v2/round.ts";
import { parseSpec } from "../v2/spec.ts";
const spec = parseSpec(
	JSON.stringify({
		kind: "decision",
		title: "Report",
		questions: [{ id: "Q1", prompt: "Monthly?", options: [{ label: "Yes" }, { label: "No" }], recommended: "Yes" }],
	}),
);
test("accepted but disconnected: retry sends the original unchanged default only once", async () => {
	let db = null;
	const sent = new Map();
	const commit = async (before, after) => {
		if (before !== db) throw new Error("stale");
		db = after;
	};
	const send = async (args) => {
		if (!sent.has(args.requestId)) {
			sent.set(args.requestId, args);
			throw new Error("disconnected");
		}
	};
	await expect(deliver(spec, db, commit, send)).rejects.toThrow("disconnected");
	expect(readRound(db).pending.text).toBe("Report\nQ1: Yes");
	await deliver(spec, db, commit, send);
	expect([...sent.values()]).toEqual([
		{ requestId: expect.any(String), parts: ["Report\nQ1: Yes"], whenBusy: "followUp" },
	]);
	const round = readRound(db);
	expect(round.sent.text).toBe("Report\nQ1: Yes");
	expect(preview(spec, { ...revise(round), fields: { "choice:Q1": "No" } }).text).toMatch(
		/Revision 1.*Report\nQ1: No/s,
	);
});
test("cross-device race: only the first reservation can deliver", async () => {
	let db = null,
		count = 0;
	const run = () =>
		deliver(
			spec,
			null,
			async (before, after) => {
				if (before !== db) throw new Error("conflict");
				db = after;
			},
			async () => {
				count++;
			},
		);
	await Promise.allSettled([run(), run()]);
	expect(count).toBe(1);
	await expect(
		deliver(
			spec,
			db,
			async () => {},
			async () => {},
		),
	).rejects.toThrow("Already submitted");
});
test("changing a choice after manual editing requires explicit reconciliation", async () => {
	const draft = readRound(null);
	const edit = { text: "I prefer the monthly report.", base: preview(spec, draft).base };
	const changed = { ...draft, edit, fields: { "choice:Q1": "No" } };
	expect(preview(spec, changed)).toMatchObject({ conflict: true, text: edit.text, base: "Report\nQ1: No" });
	await expect(
		deliver(
			spec,
			JSON.stringify(changed),
			async () => {},
			async () => {},
		),
	).rejects.toThrow(/Resolve/);
});

test("a revision identifies affected topics only for answers that changed, even after reopening", () => {
	const q = spec.questions[0];
	const card = parseSpec(
		JSON.stringify({
			...spec,
			questions: [
				{ ...q, affects: ["Invoice cadence"] },
				{ ...q, id: "Q2", affects: ["Staffing"] },
			],
		}),
	);
	const sent = { ...readRound(null), sent: { id: "before", text: "Report\nQ1: Yes\nQ2: Yes" } };
	const next = readRound(JSON.stringify(revise(sent, card)));
	expect(preview(card, next).text).not.toContain("Revisit");
	const changed = preview(card, { ...next, fields: { "choice:Q1": "No" } });
	expect(changed.text).toContain("Revisit after Q1: Invoice cadence");
	expect(changed.text).not.toContain("Staffing");
	expect(sent.sent.text).toContain("Q1: Yes");
});

test("retry uses the valid reservation even if the supporting chart failed since submission", async () => {
	const { lessons } = await import("./connected-reply.mjs");
	const card = {
		...lessons,
		questions: [{ ...lessons.questions[0], recommended: "Pass", reason: "Attendance is high." }],
		charts: [{ title: "Attendance", supports: ["Q1"], table: false, points: [{ label: "May", value: 50 }] }],
	};
	let db = null;
	const commit = async (before, after) => { expect(before).toBe(db); db = after; };
	const attempts = [];
	await expect(deliver(card, db, commit, async args => {
		attempts.push(args);
		throw new Error("disconnected");
	})).rejects.toThrow("disconnected");
	card.charts[0].failed = true;
	expect(preview(card, readRound(null)).error).toContain("Q1");
	expect(preview(card, readRound(db))).toMatchObject({ text: "Lesson plans\nQ1: Pass", error: undefined });
	for (const text of ["/command", "x".repeat(32001)]) {
		const bad = readRound(db);
		bad.pending.text = text;
		await expect(deliver(card, JSON.stringify(bad), async () => {}, async args => attempts.push(args))).rejects.toThrow();
	}
	await deliver(card, db, commit, async args => attempts.push(args));
	expect(attempts).toEqual([attempts[0], attempts[0]]);
	expect(readRound(db).sent.text).toBe("Lesson plans\nQ1: Pass");
});

test("a legacy offer does not opt into adjacent reviews or suppress partially completed work", () => {
	const offer = { revision: 0, fields: { "legacy:offers": "Estimate $25" } };
	const research = { kind: "research", title: "Report", findings: [{ id: "one" }, { id: "two" }] };
	const analysis = { kind: "analysis", title: "Invoices" };
	const plan = { kind: "plan", title: "Steps", steps: [{ id: "start", title: "Start" }] };
	for (const card of [research, analysis, plan]) {
		expect(preview(card, offer)).toMatchObject({ text: "Estimate $25", error: undefined });
	}
	const partial = patch => ({ ...offer, fields: { ...offer.fields, ...patch } });
	expect(preview(research, partial({ "research.compare.one": "yes" })).error).toMatch(/at least two/);
	expect(preview(analysis, partial({ "analysis:context": "Cost 25" })).error).toMatch(/question/);
	expect(preview(analysis, partial({ "analysis:view": "private" })).text).toBe("Estimate $25");
	expect(preview(plan, partial({ "plan.note": "Check" })).text).toContain("Overall: Check\nEstimate $25");
	expect(preview({ ...spec, questions: [{ ...spec.questions[0], sensitive: true }] }, offer).error).toContain("Q1");
});

test("the same question ID in adjacent fences never shares a choice, note, or revision impact", () => {
	const card = (title, topic, sensitive) => ({
		...spec, title, questions: [{ ...spec.questions[0], sensitive, affects: [topic] }],
	});
	const mixed = { kind: "mixed", title: "Combined reply", parts: [
		{ block: 1, spec: card("Monthly", "Cadence", false) },
		{ block: 3, spec: card("Publish", "Audience", true) },
	] };
	const fields = { "1:choice:Q1": "No", "1:note:Q1": "Weekly" };
	const draft = { revision: 0, fields };
	expect(preview(mixed, draft).error).toContain("Q1");
	fields["3:choice:Q1"] = "Decide later";
	const text = "Monthly\nQ1: No\n  Note: Weekly\n\nPublish\nQ1: Decide later (unresolved)";
	expect(preview(mixed, draft)).toMatchObject({ text, error: undefined });
	const next = revise({ ...draft, sent: { id: "old", text } }, mixed);
	const revision = preview(mixed, { ...next, fields: { ...fields, "1:choice:Q1": "Yes" } });
	expect(revision.text).toContain("Revisit after Q1: Cadence");
	expect(revision.text).not.toContain("Audience");
});
