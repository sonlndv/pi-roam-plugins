import { deferrals, lineKey, questionDraft } from "./decision.ts";
import type { Decision, EvidenceChart, Fields, Matrix } from "./types.ts";

// A table can replace a renderer, not missing or ambiguous data.
export function chartStatus({ points, table, failed }: EvidenceChart) {
	const labels = points.map((p) => lineKey(p.label));
	if (labels.includes("") || new Set(labels).size !== labels.length)
		return { problem: "Use distinct, single-line labels.", supported: false };
	if (points.some((p) => p.value === null || !Number.isFinite(p.value)))
		return { problem: "Some values are unknown.", supported: false };
	if (points.some((p) => p.value! < 0))
		return { problem: "This chart cannot display negative values.", supported: table };
	if (failed) return { problem: "Could not display this chart.", supported: table };
	return { supported: true };
}

export function withoutEvidence(q: Decision["questions"][number], fields: Fields, missing: string[]) {
	const { choiceKey, selected } = questionDraft(q, fields);
	const choice = fields[choiceKey] && selected;
	const review = !choice
		? "Choose explicitly or defer."
		: deferrals.includes(choice)
			? "Still deferred."
			: `Review your choice: ${choice}.`;
	return { ...q, recommended: undefined, reason: `Evidence unavailable: ${missing.join(", ")}. ${review}` };
}

export function validateMatrix({ title, columns, rows }: Matrix) {
	if (!lineKey(title)) return "Use a single-line title.";
	for (const labels of [columns, rows.map((row) => row.criterion)]) {
		const keys = labels.map(lineKey);
		if (keys.includes("") || new Set(keys).size !== labels.length) {
			return "Use distinct, single-line alternatives and criteria.";
		}
	}
	if (!rows.some((row) => row.decisive)) return "Mark at least one decisive criterion.";
	for (const { criterion, values } of rows) {
		if (values.length !== columns.length || values.some((value) => value !== null && !lineKey(value))) {
			return `${criterion}: provide one single-line value per alternative, or null for unknown.`;
		}
	}
}
