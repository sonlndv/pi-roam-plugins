import { expect, test } from "vitest";
import { parseSpec } from "../v2/spec.ts";
import { lessons } from "./connected-reply.mjs";

const [estimate, comparison] = lessons.sections;
const parse = (sections) => parseSpec(JSON.stringify({ ...lessons, sections }));
test("an answer links by unique section ID only, not title, proximity or another comparison", () => {
	expect(parse([comparison, estimate]).sections).toEqual([comparison, estimate]);
	expect(() => parse([estimate, comparison, estimate])).toThrow(/distinct/);
	expect(() => parse([comparison])).toThrow(/estimate/);
	expect(() => parse([estimate, { ...comparison, estimate: comparison.id }])).toThrow(/estimate/);
	expect(() => parse([estimate, { ...comparison, estimate: "Pay" }])).toThrow(/estimate/);
});

test("estimates accept bounded units and whole-dollar inputs, never formulas or injected reply lines", () => {
	for (const changes of [
		{ quantity: -1 },
		{ quantity: 1_000_001 },
		{ rate: "25" },
		{ rate: 1.5 },
		{ rate: 1_000_001 },
		{ formula: "quantity * rate" },
		{ unit: "lessons\nQ2: Yes" },
		{ title: "One\rTwo" },
	])
		expect(() => parse([{ ...estimate, ...changes }])).toThrow();
});

test("supporting charts use explicit question links, distinct IDs and bounded inline points", () => {
	const chart = { id: "sessions", title: "Lessons", supports: ["Q1"], table: true, points: [{ label: "May", value: 10 }] };
	const withCharts = (charts) => parseSpec(JSON.stringify({ ...lessons, charts }));
	expect(withCharts([chart]).charts).toEqual([chart]);
	for (const patch of [
		{ id: estimate.id }, { supports: ["Q2"] }, { supports: ["Q1", "Q1"] },
		{ failed: true }, { source: "file" }, { points: Array(100).fill(chart.points[0]) },
	]) expect(() => withCharts([{ ...chart, ...patch }])).toThrow();
	expect(() => withCharts([chart, chart])).toThrow();
});

import { preview, readRound } from "../v2/round.ts";
import { rule } from "./changing-advice.mjs";

test("unusable chart data cannot justify a default, including one from a rule", () => {
	const question = { ...lessons.questions[0], id: "Q2", recommended: "Pass" };
	const render = (points, table, fields = {}) => {
		const spec = parseSpec(JSON.stringify({
			...lessons, questions: [...lessons.questions, question], rules: [rule],
			charts: [{ id: "sessions", title: "Lessons", supports: ["Q1"], table, points }],
		}));
		return preview(spec, { ...readRound(null), fields });
	};
	const one = { label: "May", value: 1 };
	const negative = [{ ...one, value: -2 }];
	for (const [points, table] of [[negative, false], [[one, one], true], [[{ ...one, value: null }], true]]) {
		expect(render(points, table)).toMatchObject({ text: "Lesson plans\nQ2: Pass", error: expect.stringContaining("Q1") });
		expect(render(points, table, { "choice:Q1": "Pass" })).toMatchObject({ text: "Lesson plans\nQ1: Pass\nQ2: Pass", error: undefined });
	}
	for (const [points, table] of [[negative, true], [[one], false]]) {
		expect(render(points, table)).toMatchObject({ text: "Lesson plans\nQ1: Pay per lesson\nQ2: Pass", error: undefined });
	}
});
