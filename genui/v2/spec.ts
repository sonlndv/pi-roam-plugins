import {
	arr,
	bool,
	checkValue,
	described,
	int,
	nul,
	num,
	obj,
	oneOf,
	opt,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { limits, validateAnalysis } from "./analysis.ts";
import { quantityLimit, validateAnswer } from "./answer.ts";
import { validateDecision } from "./decision.ts";
import { validatePlan, validateResearch } from "./reviews.ts";
import type { Spec } from "./types.ts";

// The tool name supplies `kind`; every other field is identical on both sides.
const text = (max = 4000) => str({ max, pattern: "\\S" });
const id = text(80);
const common = { title: text(240), context: opt(text()) };
const step = obj({ id, title: text(240), detail: opt(text()), dependsOn: opt(arr(id, { max: 100 })) });
const steps = arr(step, { min: 1, max: 100 });
const cell = union([str({ max: limits.cell }), num(), bool(), nul()]);

const findings = arr(
	obj({
		id,
		claim: text(),
		basis: oneOf("direct", "inference", "conflicting", "unknown"),
		explanation: text(),
		sources: arr(obj({ title: text(240), url: opt(text(2048)), date: opt(text(80)), note: opt(text()) }), {
			max: 20,
		}),
	}),
	{ min: 1, max: 50 },
);
const table = {
	columns: arr(text(limits.name), { min: 1, max: limits.columns }),
	rows: arr(arr(cell, { min: 1, max: limits.columns }), { min: 1, max: limits.rows }),
	asOf: opt(text(120)),
	source: opt(text()),
};
const decision = {
	...common,
	history: opt(arr(text(), { max: 50 })),
	questions: arr(
		obj({
			id,
			prompt: text(),
			affects: opt(arr(text(160), { max: 10 })),
			context: opt(text()),
			sensitive: opt(described(bool(), "True for deliberate sensitive choices. Never preselected. Use the native approval mechanism for new permission.")),
			intent: opt(described(oneOf("implementation"), "For a choice within an already authorized task; does not grant new permission.")),
			lowRisk: opt(
				described(
					bool(),
					"Allow one-tap replies only for a harmless, reversible standalone choice. Never for approvals, sensitive or unclear stakes.",
				),
			),
			options: arr(obj({ label: text(240), detail: opt(text()) }), { min: 2, max: 20 }),
			recommended: opt(described(text(240), "Exact option label; explain in reason. Not the person's answer.")),
			reason: opt(text()),
		}),
		{ min: 1, max: 10 },
	),
};
const sectionId = str({ pattern: "^[A-Za-z][A-Za-z0-9_-]{0,63}$" });
const dollars = int({ min: 0, max: 1_000_000 });
const section = { id: sectionId, title: text(120) };
export const parameters = {
	decision: obj(decision),
	answer: obj({
		...decision,
		charts: opt(
			arr(
				obj({
					...section,
					supports: described(arr(id, { min: 1, max: 10 }), "Question IDs requiring this evidence."),
					table: described(bool(), "Include an equivalent table of the same exact values."),
					points: described(
						arr(obj({ label: text(80), value: union([num(), nul()]) }), { min: 1, max: 12 }),
						"Illustrative nonnegative values only. Use null for unknowns.",
					),
				}),
				{ max: 4 },
			),
		),
		rules: opt(
			arr(
				obj({
					kind: oneOf("lowerCost"),
					question: described(id, "Question ID. Omit static recommended and reason for this question."),
					comparison: described(sectionId, "Comparison section ID."),
					estimateOption: described(text(240), "Exact option label for the estimate."),
					fixedOption: described(text(240), "Exact option label for the fixed alternative."),
				}),
				{ max: 10 },
			),
		),
		sections: arr(
			union([
				obj({
					...section,
					kind: oneOf("estimate"),
					unit: text(48),
					quantity: described(union([int({ min: 0, max: quantityLimit }), nul()]), "Use null for unknown quantity."),
					rate: dollars,
				}),
				obj({
					...section,
					kind: oneOf("analysis"),
					...table,
					sourceKind: oneOf("query", "illustration"),
					itemColumn: described(text(limits.name), "Column of unique, stable, single-line item labels."),
					valueColumn: described(text(limits.name), "One value per item for explicit review and inclusion."),
				}),
				obj({
					...section,
					kind: oneOf("matrix"),
					columns: described(arr(text(80), { min: 2, max: 8 }), "Distinct alternatives being compared."),
					rows: arr(
						obj({
							criterion: text(120),
							values: described(arr(union([text(240), nul()]), { min: 2, max: 8 }), "One value per column, in order. Use null for unknowns."),
							decisive: opt(described(bool(), "Mark at least one key difference to show inline.")),
						}),
						{ min: 1, max: 24 },
					),
					caveat: opt(described(text(), "Include any exception that could reverse the conclusion.")),
				}),
				obj({ ...section, kind: oneOf("plan"), steps }),
				obj({ ...section, kind: oneOf("research"), findings }),
				obj({ ...section, kind: oneOf("comparison"), estimate: sectionId, fixedLabel: text(120), fixed: dollars }),
			]),
			{ min: 1, max: 12 },
		),
	}),
	plan: obj({ ...common, steps, previous: opt(steps), unresolved: opt(arr(text(), { max: 100 })) }),
	research: obj({ ...common, findings }),
	analysis: obj({
		...common,
		sourceKind: opt(oneOf("query", "illustration")),
		purpose: opt(oneOf("review", "monitoring")),
		...table,
	}),
};

export function parseSpec(source: string, reviver?: Parameters<typeof JSON.parse>[1]): Spec {
	if (typeof source !== "string" || source.length > 1024 * 1024)
		throw new Error("Use up to 1,048,576 characters of GenUI JSON.");
	let value: unknown;
	try {
		value = JSON.parse(source, reviver);
	} catch {
		throw new Error("Expected one JSON object inside the genui fence.");
	}
	if (
		!value ||
		typeof value !== "object" ||
		!("kind" in value) ||
		typeof value.kind !== "string" ||
		!Object.hasOwn(parameters, value.kind)
	) {
		throw new Error("Set kind to answer, decision, plan, research or analysis.");
	}
	const { kind, ...input } = value;
	const error = checkValue(parameters[kind as Spec["kind"]], input);
	if (error) throw new Error(`${kind} ${error}`);
	const spec = value as Spec;
	const issue = validate(spec);
	if (issue) throw new Error(issue);
	return spec;
}

function validate(spec: Spec) {
	switch (spec.kind) {
		case "answer":
			return validateAnswer(spec);
		case "decision":
			return validateDecision(spec);
		case "plan":
			return validatePlan(spec);
		case "research":
			return validateResearch(spec);
		case "analysis":
			return validateAnalysis(spec);
	}
}
