import { expect, test } from "vitest";
import { parseSpec } from "../v2/spec.ts";
import { preview, readRound } from "../v2/round.ts";
import { answer, rates, plan, study } from "./review-contributions.mjs";

const parse = (...sections) => parseSpec(JSON.stringify({ ...answer, sections }));

test("answer sections require distinct stable item identities, valid links and safe single-line values", () => {
	expect(parse(...answer.sections)).toEqual(answer);
	for (const invalid of [
		{ ...rates, itemColumn: "Rate" },
		{ ...rates, valueColumn: "missing" },
		{ ...rates, rows: [rates.rows[0], ["Cedar", "$31", null]] },
		{ ...rates, rows: [["Ce\u200bdar", "$25", null]] },
		{ ...rates, rows: [["Cedar", "$25\nQ2: Yes", null]] },
		{ ...rates, sourceKind: "query" },
		{ ...plan, steps: [plan.steps[0]] },
		{ ...study, findings: [...study.findings, ...study.findings] },
		{ ...study, findings: [{ ...study.findings[0], basis: "direct" }] },
	])
		expect(() => parse(invalid)).toThrow();
});

test("original estimate drafts survive adding review sections; no unrelated standalone reviews or notes are adopted", () => {
	const round = readRound(
		JSON.stringify({
			revision: 0,
			fields: {
				"choice:Q1": "Pass",
				"included:lesson": "Estimate · Pay per lesson: 40 lessons × $25 = $1,000",
				"analysis:context": "Other records",
				"research.challenge.F1": "yes",
				"plan.note.S2": "Unrelated note",
			},
		}),
	);
	expect(preview(parse(...answer.sections), round).text).toBe(
		"Pricing review\nQ1: Pass\nEstimate · Pay per lesson: 40 lessons × $25 = $1,000",
	);
});
