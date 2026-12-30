import { initialView, isCancellation, limits, type View } from "./analysis.ts";
import { compileFormula, formulaLimit } from "./analysis-formula.ts";
import type { Analysis, Fields } from "./types.ts";

function decode(text: string): View {
	if (text.length > 4000) throw new Error("View too large.");
	const parsed = JSON.parse(text);
	const { group, split = "", measure, formula, filter, op, sort, desc } = parsed;
	if (
		!filter ||
		![group, split, measure, filter.column, sort].every((c) => typeof c === "string" && c.length <= limits.name) ||
		!measure ||
		!["sum", "count", "mean", "money"].includes(op) ||
		typeof desc !== "boolean" ||
		!["contains", "exclude", "active"].includes(filter.mode) ||
		(filter.mode === "active" && !filter.column) ||
		typeof filter.text !== "string" ||
		filter.text.length > 200 ||
		typeof formula !== "string" ||
		formula.length > formulaLimit
	)
		throw new Error("Invalid saved view.");
	return {
		group,
		...(split ? { split } : {}),
		measure,
		formula,
		op,
		sort,
		desc,
		filter: { column: filter.column, mode: filter.mode, text: filter.text },
	};
}

function compatible(data: Analysis, view: View) {
	for (const name of [view.group, view.split, view.measure, view.filter.column, view.sort]) {
		if (name && !data.columns.includes(name)) throw new Error(`Missing column: ${name}`);
	}
	if (view.op === "money" && view.formula) throw new Error("Clear the formula before choosing an exact money sum.");
	if (view.formula) compileFormula(view.formula, data.columns);
	return view;
}

export function readView(data: Analysis, fields: Fields): View {
	const saved = fields["analysis:view"];
	return saved ? compatible(data, decode(saved)) : initialView(data);
}

export function editView(data: Analysis, fields: Fields, next: View): Fields {
	const text = JSON.stringify(next);
	const normalized = compatible(data, decode(text));
	// A source change can invalidate the previous column references. Keep that
	// configuration for Undo without applying it against the new schema.
	const prior = decode(fields["analysis:view"] || JSON.stringify(initialView(data)));
	const undo = JSON.stringify(prior);
	if (JSON.stringify(normalized) === undo) return {};
	return { "analysis:view": text, "analysis:undo": undo };
}

export function undoView(fields: Fields): Fields {
	return { "analysis:view": fields["analysis:undo"] ?? "", "analysis:undo": "" };
}

// Parse only affirmative edits. Questions, ambiguous columns and unrecognized
// operations stay outside the analysis; the caller can offer Ask Pi instead.
export function instruction(data: Analysis, current: View, request: string): View {
	const message = "Try “Group cost by school” or “Sort by cost descending”. Questions belong in Ask Pi.";
	if (request.length > 240 || /[?？\n]/.test(request)) throw new Error(message);
	const text = request.trim().toLowerCase();
	const column = (name: string) => {
		const match = data.columns.find((c) => c.trim().toLowerCase() === name.trim());
		if (!match) throw new Error(`Unknown column: ${name}`);
		return match;
	};
	const calculate = /^calculate (.+)$/i.exec(request.trim());
	if (calculate) {
		if (current.op === "money") throw new Error("Switch out of money mode before using a formula.");
		const formula = calculate[1].trim();
		compileFormula(formula, data.columns);
		return { ...current, formula, op: current.op === "count" ? "sum" : current.op };
	}
	if (text === "reset view") return initialView(data);
	if (text === "clear filter") return { ...current, filter: initialView(data).filter };
	const order = /^sort by (.+?)( ascending| descending)?$/.exec(text);
	if (order) return { ...current, sort: column(order[1]), desc: order[2] === " descending" };
	const [grouping, exclusion, extra] = text.split(" and ");
	const group = /^(group|pivot|average|sum)(?: (.+?))? by (.+?)(?: across (.+))?$/.exec(grouping);
	if (!group || extra !== undefined) throw new Error(message);
	const next = { ...current, group: column(group[3]) };
	if (group[4]) next.split = column(group[4]);
	if (group[2]) {
		next.measure = column(group[2]);
		next.formula = "";
		if (current.op !== "money") next.op = "sum";
	}
	if (group[1] === "average") next.op = "mean";
	if (group[1] === "sum") next.op = "sum";
	if (exclusion !== undefined) {
		if (exclusion !== "exclude cancellations") throw new Error(message);
		const matches = data.columns.filter((_, i) => data.rows.some((row) => isCancellation(row[i])));
		if (matches.length !== 1) throw new Error("Choose a cancellation column with the filter controls.");
		next.filter = { column: matches[0], mode: "active", text: "" };
	}
	return next;
}

function references(view: View) {
	const uses = new Map<string, Set<string>>();
	function add(name: string, effect: string) {
		if (!name) return;
		if (!uses.has(name)) uses.set(name, new Set());
		uses.get(name)!.add(effect);
	}
	add(view.group, "grouping");
	if (view.split) add(view.split, "pivot columns");
	add(view.measure, "measure");
	add(view.filter.column, "filter");
	add(view.sort, "sorting");
	for (const match of view.formula.matchAll(/\[([^\[\]]+)\]/g)) add(match[1], view.formula);
	return uses;
}

export function prepareView(data: Analysis, saved: string) {
	const view = decode(saved);
	const uses = references(view);
	const candidates = data.columns.filter((c) => !uses.has(c));
	const missing = [];
	for (const [name, effects] of uses) {
		if (data.columns.includes(name)) continue;
		const key = name.toLowerCase();
		const suggestion =
			candidates.find((c) => c.toLowerCase() === key) ??
			candidates.find((c) => key === "teacher" && /^(employee|staff) name$/i.test(c)) ??
			(candidates.length === 1 ? candidates[0] : "");
		missing.push({ name, suggestion, effects: [...effects] });
	}
	return { view, missing };
}

// Suggestions are display-only. A separately supplied map is required to apply.
export function confirmView(data: Analysis, saved: string, confirmed: Map<string, string>): View {
	const { view, missing } = prepareView(data, saved);
	for (const { name } of missing) {
		if (!data.columns.includes(confirmed.get(name) ?? "")) throw new Error(`Choose a replacement for ${name}.`);
	}
	const rename = (name: string) => (data.columns.includes(name) ? name : (confirmed.get(name) ?? name));
	const result = {
		...view,
		group: rename(view.group),
		...(view.split ? { split: rename(view.split) } : {}),
		measure: rename(view.measure),
		sort: rename(view.sort),
		filter: { ...view.filter, column: rename(view.filter.column) },
		formula: view.formula.replace(/\[([^\[\]]+)\]/g, (_, name) => `[${rename(name)}]`),
	};
	return compatible(data, result);
}
