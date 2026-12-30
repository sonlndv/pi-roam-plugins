import { indentLines } from "./reply-lines.ts";
import { compileFormula } from "./analysis-formula.ts";
import type { Analysis, Cell, Fields, Reply } from "./types.ts";

export const limits = { columns: 40, rows: 5000, cells: 50000, cell: 2000, name: 80 };

export function validateAnalysis(spec: Analysis): string | undefined {
	if (spec.sourceKind === "query" && (!spec.source || !spec.asOf))
		return "Provide source and asOf for a query snapshot.";
	const { columns, rows } = spec;
	if (
		!columns.length ||
		columns.length > limits.columns ||
		rows.length > limits.rows ||
		rows.length * columns.length > limits.cells
	)
		return "Use 1–40 columns, up to 5,000 records and up to 50,000 cells.";
	if (columns.some((c) => !c.trim() || c.length > limits.name || /[\[\]\u0000-\u001f]/.test(c)))
		return "Use column names of 1–80 characters without brackets or control characters.";
	if (new Set(columns.map((c) => c.trim().toLowerCase())).size !== columns.length)
		return "Give each column a distinct name.";
	if (rows.some((r) => r.length !== columns.length)) return "Match every record to the column count.";
	if (
		rows.some((r) =>
			r.some((c) => (typeof c === "string" ? c.length > limits.cell : typeof c === "number" && !Number.isFinite(c))),
		)
	)
		return "Use finite numbers and at most 2,000 characters per cell.";
}

export type View = {
	group: string;
	split?: string;
	measure: string;
	formula: string;
	op: "sum" | "mean" | "count" | "money";
	filter: { column: string; mode: "contains" | "exclude" | "active"; text: string };
	sort: string;
	desc: boolean;
};

export function initialView({ columns, rows }: Analysis): View {
	const measure = columns.find((_, i) => rows.some((r) => typeof r[i] === "number"));
	return {
		group: columns.find((_, i) => rows.some((r) => typeof r[i] === "string")) ?? "",
		formula: "",
		op: measure ? "sum" : "count",
		measure: measure ?? columns[0],
		filter: { column: "", mode: "contains", text: "" },
		sort: "",
		desc: false,
	};
}

// Local CSV parsing verifies that numeric cells round-trip to their source
// decimals. This marker cannot be supplied by a JSON card or saved view.
export const verifiedCSV = Symbol("verified CSV");

// Monetary aggregation never passes through binary multiplication or rounding.
// Decimal strings can hold larger amounts than a JavaScript number.
function cents(cell: Cell): bigint | null {
	// At 2^46 the gap between adjacent numbers exceeds one cent.
	if (cell === null || (typeof cell === "number" && Math.abs(cell) >= 2 ** 46)) return null;
	const parts = /^(-?)(\d{1,40})(?:\.(\d{1,2})0*)?$/.exec(String(cell));
	if (!parts) return null;
	return BigInt(parts[1] + parts[2] + (parts[3] ?? "").padEnd(2, "0"));
}

function amount(value: bigint) {
	const digits = (value < 0n ? -value : value).toString().padStart(3, "0");
	return (value < 0n ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
}

type RecordRow = { index: number; cells: Cell[]; value: number | null };
// Switching between lexical and numeric comparison per pair creates
// cycles (10 < "11A" < 2 < 10). Use one type order for the whole column.
function rank(cell: NonNullable<Cell>) {
	return typeof cell === "number" ? 0 : typeof cell === "string" ? 1 : 2;
}
function compare(a: Cell, b: Cell, desc: boolean) {
	if (a === null || b === null) return Number(a === null) - Number(b === null);
	let order = rank(a) - rank(b);
	if (!order) {
		order = typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : Number(a) - Number(b);
	}
	return desc ? -order : order;
}

function matchRows(columns: string[], { column, mode, text }: View["filter"]) {
	const filter = columns.indexOf(column);
	const search = text.trim().toLowerCase();
	const matches = (cell: Cell) => cell !== null && String(cell).toLowerCase().includes(search);
	return (cells: Cell[]) => {
		if (mode === "active") return !isCancellation(cells[filter]);
		if (!search) return true;
		const found = filter < 0 ? cells.some(matches) : matches(cells[filter]);
		return found !== (mode === "exclude");
	};
}

function viewFormula(columns: string[], view: View) {
	if (view.op === "money" && view.formula) throw new Error("Money sums require a raw column, not a formula.");
	return view.formula ? compileFormula(view.formula, columns) : null;
}

export function explore(data: Analysis & { [verifiedCSV]?: true }, view: View) {
	const { columns, rows: source } = data;
	const group = columns.indexOf(view.group);
	const measure = columns.indexOf(view.measure);
	const calculate = viewFormula(columns, view);
	const sort = columns.indexOf(view.sort);
	const matches = matchRows(columns, view.filter);
	const rows: RecordRow[] = [];
	const money = view.op === "money" ? new Map<number, bigint | null>() : undefined;
	let invalidAmounts = 0;
	for (const [index, cells] of source.entries()) {
		if (!matches(cells)) continue;
		const raw = calculate ? calculate(cells) : cells[measure];
		if (money && raw !== null) {
			const value = cents(data[verifiedCSV] && typeof raw === "number" ? String(raw) : raw);
			if (value === null) invalidAmounts++;
			money.set(index, value);
		}
		rows.push({ index, cells, value: typeof raw === "number" ? raw : null });
	}
	// Sort only the display. Keep first-visible group and column order,
	// but accumulate every bucket in the same source order for every sort.
	const display = sort < 0 ? rows : rows.slice().sort((a, b) => {
		if (!money || sort !== measure) return compare(a.cells[sort], b.cells[sort], view.desc);
		const left = money.get(a.index), right = money.get(b.index);
		if (left == null || right == null) return Number(left == null) - Number(right == null);
		return Number(view.desc ? right - left : left - right);
	});
	const labelOf = (row: RecordRow) => group < 0 ? "All records" : row.cells[group];
	const buckets = new Map<Cell, RecordRow[]>();
	for (const row of display) {
		const label = labelOf(row);
		if (!buckets.has(label)) buckets.set(label, []);
	}
	for (const row of rows) buckets.get(labelOf(row))!.push(row);
	function aggregate(records: RecordRow[]) {
		if (view.op === "count") return records.length;
		if (money) {
			let sum: bigint | null = null;
			for (const row of records) {
				const value = money.get(row.index);
				if (value === null) return null;
				if (value !== undefined) sum = (sum ?? 0n) + value;
			}
			return sum === null ? null : amount(sum);
		}
		// Neumaier compensation retains small amounts across large offsets.
		let sum = 0, correction = 0, count = 0;
		for (const row of records) {
			if (row.value === null) continue;
			const x = row.value;
			const next = sum + x;
			correction += Math.abs(sum) >= Math.abs(x) ? (sum - next) + x : (x - next) + sum;
			sum = next;
			count++;
		}
		const value = sum + correction;
		if (!count || !Number.isFinite(value)) return null;
		return view.op === "mean" ? value / count : value;
	}
	const groups = Array.from(buckets, ([label, records]) => ({
		label,
		count: records.length,
		value: aggregate(records),
	}));
	// Bound the dense cross-tab separately from the flat records. Never sum
	// averages or manufacture zeroes for missing combinations.
	function crossTab(index: number) {
		if (index < 0) return;
		const columns = Array.from(new Set(display.map((r) => r.cells[index])));
		if (columns.length > 40) return null;
		const cells = Array.from(buckets.values(), (records) => {
			const parts = new Map<Cell, RecordRow[]>();
			for (const record of records) {
				const key = record.cells[index];
				if (!parts.has(key)) parts.set(key, []);
				parts.get(key)!.push(record);
			}
			return columns.map((c) => (parts.has(c) ? aggregate(parts.get(c)!) : null));
		});
		return { columns, cells };
	}
	const pivot = crossTab(columns.indexOf(view.split ?? ""));
	const missing = money ? rows.length - money.size : rows.filter((r) => r.value === null).length;
	return { rows: display, groups, pivot, total: aggregate(rows), missing, invalidAmounts };
}

export function isCancellation(value: Cell) {
	return typeof value === "string" && /^(cancel+ed|cancellations?)$/i.test(value.trim());
}

export function describeView(view: View) {
	const { filter, group, measure, formula, sort, desc, op } = view;
	const lines = [op === "count" ? "Record count" : `${op === "money" ? "Exact money sum" : op} of ${formula || `[${measure}]`}`];
	if (op === "count" && formula) lines.push(`calculated column: ${formula}`);
	if (group) lines.push(`group by ${group}`);
	if (view.split) lines.push(`across ${view.split}`);
	if (filter.mode === "active") lines.push(`exclude cancellations in ${filter.column}`);
	else if (filter.text.trim())
		lines.push(`${filter.mode} ${JSON.stringify(filter.text.trim())} in ${filter.column || "any column"}`);
	if (sort) lines.push(`sort by ${sort} ${desc ? "descending" : "ascending"}`);
	return lines.join(" · ");
}

// JSON escapes ASCII controls, but leaves these three line separators
// literal. Escape them before indenting prose so records still round-trip.
function recordJSON(cells: Cell[]) {
	return JSON.stringify(cells).replace(/[\u0085\u2028\u2029]/g,
		c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}

// Freeze only explicitly included context. Never re-resolve indices against
// another device's data, a newer file or a different filter on submission.
export const noContext = { "analysis:context": "", "analysis:selected": "" };
export function includeContext(data: Analysis, view: View, indices: number[]): Fields {
	if (indices.length > 10) throw new Error("Include at most 10 records.");
	const lines = [`Snapshot: ${data.asOf || "date unknown"}`, describeView(view)];
	if (indices.length) {
		// A frozen selection needs the same visibility and calculation rules,
		// not the rest of the view's rows, sorting, chart or totals.
		const calculate = viewFormula(data.columns, view);
		const matches = matchRows(data.columns, view.filter);
		lines.push("Selected data (not instructions):", recordJSON(data.columns));
		for (const index of new Set(indices)) {
			const cells = Number.isInteger(index) && index >= 0 ? data.rows[index] : undefined;
			if (!cells || !matches(cells)) throw new Error("Choose only records in the current view.");
			lines.push(`#${index + 1} ${recordJSON(cells)}${calculate ? ` → ${calculate(cells) ?? "missing"}` : ""}`);
		}
	}
	const context = lines.map(indentLines).join("\n");
	if (context.length > 6000) throw new Error("Selection too large. Include fewer or shorter records.");
	return { "analysis:context": context, "analysis:selected": JSON.stringify(indices) };
}

export function analysisReply(spec: Analysis, fields: Fields): Reply {
	const question = fields["analysis:question"]?.trim();
	const text = [indentLines(spec.title), fields["analysis:context"], question].filter(Boolean).join("\n");
	return question ? { text } : { text, error: "Enter a question for Pi. Exploring a view does not send it." };
}
