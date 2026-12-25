import { expect, test } from "vitest";
import { parseSpec } from "../v2/spec.ts";
import { preview, readRound, revise } from "../v2/round.ts";
import { lessons } from "./connected-reply.mjs";
import { rule } from "./changing-advice.mjs";

const parse = (patch = {}) => parseSpec(JSON.stringify({ ...lessons, rules: [rule], ...patch }));
const [estimate, comparison] = lessons.sections;

test("unknown quantity never invents a default, even once the reader supplies an input", () => {
	const spec = parse({ sections: [{ ...estimate, quantity: null }, comparison] });
	for (const fields of [{}, { "quantity:lesson": "40" }]) {
		expect(preview(spec, { ...readRound(null), fields })).toMatchObject({
			text: "Lesson plans",
			error: expect.stringContaining("Q1"),
		});
	}
});

test("a Kept recommendation remains the prior answer when explicitly reselected in a Revision", () => {
	const spec = parse({ questions: [{ ...lessons.questions[0], affects: ["Schedule"] }] });
	const sent = { ...readRound(null), sent: { id: "original", text: "Lesson plans\nQ1: Pay per lesson" } };
	const revision = revise(sent, spec);
	expect(preview(spec, { ...revision, fields: { "choice:Q1": "Pay per lesson" } }).text).not.toContain("Revisit");
	expect(preview(spec, { ...revision, fields: { "choice:Q1": "Pass" } }).text).toContain("Revisit after Q1: Schedule");
});

test("only unambiguous question → comparison → estimate links can advise", () => {
	for (const rules of [
		[rule, rule],
		[{ ...rule, kind: "formula" }],
		[{ ...rule, question: "Q2" }],
		[{ ...rule, comparison: "lesson" }],
		[{ ...rule, comparison: "Costs" }],
		[{ ...rule, fixedOption: "pass" }],
		[{ ...rule, fixedOption: rule.estimateOption }],
	])
		expect(() => parse({ rules })).toThrow();
	expect(() => parse({ questions: [{ ...lessons.questions[0], recommended: "Pass" }] })).toThrow();
	expect(() => parse({ sections: [estimate, { ...comparison, estimate: "options" }] })).toThrow();
});

test("ties, stale quantities, changed defaults and sensitive questions never submit by implication", () => {
	const spec = parse();
	const round = readRound(null);
	expect(preview(spec, round)).toMatchObject({ text: "Lesson plans\nQ1: Pay per lesson", error: undefined });
	for (const value of ["48", "60", "-1", "", "1.5", "25*40", "1000001"]) {
		const draft = { ...round, fields: { "quantity:lesson": value } };
		expect(preview(spec, draft)).toMatchObject({ text: "Lesson plans", error: expect.stringContaining("Q1") });
	}
	const sensitive = parse({ questions: [{ ...lessons.questions[0], sensitive: true }] });
	expect(preview(sensitive, round)).toMatchObject({ text: "Lesson plans", error: expect.stringContaining("Q1") });
	const resolved = { ...round, fields: { "quantity:lesson": "60", "choice:Q1": "Pass" } };
	expect(preview(spec, resolved)).toMatchObject({ text: "Lesson plans\nQ1: Pass", error: undefined });
});
