import { validateAnalysis } from "./analysis.ts";
import { lineKey } from "./decision.ts";
import { validatePlan, validateResearch } from "./reviews.ts";
import type { Analysis, Answer, Fields, ValueReview, ItemReview } from "./types.ts";

type Section = Answer["sections"][number];
export type Contribution = { item: string; text: string; note?: string };

// Frozen at inclusion. Never resolve an item against today's rows or quantity.
export function contributions(section: Section, fields: Fields): Contribution[] {
	const saved = fields[`review:${section.id}`];
	if (saved) {
		const items = JSON.parse(saved);
		if (
			!Array.isArray(items) ||
			!items.every(
				(c) =>
					typeof c?.item === "string" &&
					typeof c.text === "string" &&
					(c.note === undefined || typeof c.note === "string"),
			)
		)
			throw new Error("Invalid review snapshot.");
		return items;
	}
	const prior = section.kind === "estimate" && fields[`included:${section.id}`];
	return prior ? [{ item: section.id, text: prior }] : [];
}

export function saveContributions(section: Section, items: Contribution[]): Fields {
	const patch = { [`review:${section.id}`]: JSON.stringify(items) };
	if (section.kind === "estimate") patch[`included:${section.id}`] = "";
	return patch;
}

export function labelled(items: Contribution[]) {
	const totals = new Map<string, number>();
	const numbered = items.map((entry) => {
		const key = entry.item.normalize();
		const index = (totals.get(key) ?? 0) + 1;
		totals.set(key, index);
		return { entry, key, index };
	});
	return numbered.map(({ entry, key, index }) => ({
		entry,
		label: totals.get(key) === 1 ? entry.text : `Alternative ${index} · ${entry.text}`,
	}));
}

export function validateValues({ title, itemColumn, valueColumn }: ValueReview, data: Analysis) {
	const error = validateAnalysis(data);
	if (error) return error;
	const item = data.columns.indexOf(itemColumn);
	const value = data.columns.indexOf(valueColumn);
	if (!lineKey(title) || !lineKey(itemColumn) || !lineKey(valueColumn) || item < 0 || value < 0 || item === value)
		return "Provide a single-line title and distinct item and value columns present in this snapshot.";
	const seen = new Set<string>();
	for (const row of data.rows) {
		const label = row[item];
		const key = typeof label === "string" && label.length <= 120 && lineKey(label);
		if (!key || key !== label.normalize() || seen.has(key))
			return "Use distinct single-line item labels of up to 120 characters.";
		seen.add(key);
		const cell = row[value];
		if (typeof cell === "string" && !lineKey(cell)) return "Use single-line reviewed values or null for unknown.";
	}
}

export function validateItems(section: ItemReview) {
	const error = section.kind === "plan" ? validatePlan(section) : validateResearch(section);
	if (error) return error;
	const labels = section.kind === "plan" ? section.steps.map((s) => s.title) : section.findings.map((f) => f.claim);
	if (!lineKey(section.title) || labels.some((label) => !lineKey(label))) return "Use single-line review labels.";
}
