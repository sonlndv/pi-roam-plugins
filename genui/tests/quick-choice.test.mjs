import { expect, test } from "vitest";
import { deliver, preview, readRound } from "../v2/round.ts";
import { parseSpec } from "../v2/spec.ts";

const monthly = {
	id: "Q1",
	prompt: "Use the monthly report?",
	options: [{ label: "Yes" }, { label: "No" }],
	recommended: "Yes",
	lowRisk: true,
};
const decision = (...questions) => parseSpec(JSON.stringify({ kind: "decision", title: "Report", questions }));
const spec = decision(monthly);
const quick = { standalone: true, choice: "No" };

test("quick send cannot skip review for unclear stakes, sensitive approvals, multiple questions or an existing draft", async () => {
	expect(() => decision({ ...monthly, lowRisk: "true" })).toThrow(/lowRisk/);
	const approval = decision({ ...monthly, sensitive: true });
	expect(preview(approval, readRound(null))).toMatchObject({ text: "Report", error: expect.any(String) });
	const unexpected = () => {
		throw new Error("Must not reserve or send");
	};
	for (const [card, draft, request = quick] of [
		[decision({ ...monthly, lowRisk: undefined })],
		[decision({ ...monthly, lowRisk: false })],
		[approval],
		[decision(monthly, { ...monthly, id: "Q2" })],
		[spec, null, { ...quick, standalone: false }],
		[spec, null, { ...quick, choice: "Decide later" }],
		[spec, { fields: { "note:Q1": "" } }],
		[spec, { fields: { "round:note": "Keep this" } }],
		[spec, { fields: { "choice:Q1": "Yes" } }],
		[spec, { edit: { base: "Report\nQ1: Yes", text: "My answer" } }],
		[spec, { revision: 1 }],
	]) {
		const saved = draft ? JSON.stringify({ ...readRound(null), ...draft }) : null;
		await expect(deliver(card, saved, unexpected, unexpected, request)).rejects.toThrow(/Review/);
	}
});

test("a quick reply reserves the deliberate answer, never the recommendation, even across retry", async () => {
	let saved = null;
	const attempts = [];
	const commit = async (before, after) => {
		expect(before).toBe(saved);
		saved = after;
	};
	const send = async (args) => {
		attempts.push(args);
		if (attempts.length === 1) throw new Error("Disconnected");
	};
	await expect(deliver(spec, saved, commit, send, quick)).rejects.toThrow(/Disconnected/);
	expect(preview(spec, readRound(saved)).text).toBe("Report\nQ1: No");
	await expect(deliver(spec, saved, commit, send, { ...quick, choice: "Yes" })).rejects.toThrow(/Review/);
	await deliver(spec, saved, commit, send);
	expect(attempts).toHaveLength(2);
	expect(attempts[0].parts).toEqual(["Report\nQ1: No"]);
	expect(attempts[1]).toEqual(attempts[0]);
});
