import { parseSpec } from "./spec.ts";
import { limits, validateAnalysis, verifiedCSV } from "./analysis.ts";
import type { Analysis, Cell } from "./types.ts";

const maxBytes = 1024 * 1024;

function cell(value: string): Cell {
	if (value === "") return null;
	// Keep identifiers with leading zeros and very large integers intact.
	if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(value)) {
		const number = Number(value);
		// Preserve source digits when coercion would silently lose precision.
		// Ordinary numeric measures still accept e.g. 12.00 and 0.10.
		if (value.includes(".")) {
			// Very small measurements stringify in exponential notation but
			// are still valid numeric data (and never valid whole cents).
			if (number !== 0 && Math.abs(number) < 1e-6) return number;
			const decimal = value.replace(/0+$/, "").replace(/\.$/, "");
			if (String(number) !== decimal && decimal !== "-0") return value;
		}
		if (Math.abs(number) <= Number.MAX_SAFE_INTEGER) return number;
	}
	return value;
}

export function parseCSV(text: string, asOf: string): Analysis {
	if (text.length > maxBytes || text.includes("\0")) throw new Error("Select UTF-8 CSV up to 1 MiB.");
	const columns: string[] = [],
		rows: Cell[][] = [];
	let offset = text.charCodeAt(0) === 0xfeff ? 1 : 0;
	while (offset < text.length) {
		const record: string[] = [];
		while (true) {
			let value = "";
			if (text[offset] === '"') {
				offset++;
				while (true) {
					const end = text.indexOf('"', offset);
					if (end === -1) throw new Error("Unclosed quote in CSV.");
					value += text.slice(offset, end);
					offset = end + 1;
					if (text[offset] !== '"') break;
					value += '"';
					offset++;
				}
			} else {
				const start = offset;
				while (offset < text.length && !',"\n\r'.includes(text[offset])) offset++;
				value = text.slice(start, offset);
			}
			if (record.length >= limits.columns || value.length > limits.cell)
				throw new Error("CSV exceeds column or cell limit.");
			record.push(value);
			const delimiter = text[offset++];
			if (delimiter === ",") continue;
			if (delimiter === "\r" && text[offset] === "\n") offset++;
			if (delimiter && delimiter !== "\r" && delimiter !== "\n")
				throw new Error("Unexpected quote or delimiter in CSV.");
			break;
		}
		if (!columns.length) columns.push(...record.map((c) => c.trim()));
		else {
			if (record.length !== columns.length) throw new Error("CSV record does not match its header.");
			rows.push(record.map(cell));
			if (rows.length > limits.rows || rows.length * columns.length > limits.cells)
				throw new Error("CSV exceeds row or cell limit.");
		}
	}
	const data: Analysis = { kind: "analysis", title: "Selected CSV", columns, rows, asOf };
	const error = validateAnalysis(data);
	if (error) throw new Error(error);
	return Object.defineProperty(data, verifiedCSV, { value: true });
}

// Read-only capability obtained by the host's explicit local file picker. This
// module accepts neither path strings nor stored handles or network locations.
export type Reader = {
	queryPermission(options: { mode: "read" }): Promise<PermissionState>;
	getFile(): Promise<Blob>;
};
export type Review = { current: Analysis; pending?: Analysis };

// Compare decimal values without converting the significand to Number or
// expanding a potentially enormous exponent. Input is a valid JSON number.
function decimalKey(token: string) {
	const [mantissa, exponent = "0"] = token.toLowerCase().split("e");
	const [whole, fraction = ""] = mantissa.replace(/^-/, "").split(".");
	const digits = (whole + fraction).replace(/^0+/, "");
	if (!digits) return "0";
	let end = digits.length;
	while (digits[end - 1] === "0") end--;
	return digits.slice(0, end) + "e" + (Number(exponent) - fraction.length + digits.length - end);
}

// JSON.parse has already rounded the value when the reviver runs. Keep
// lossy tokens as text, just as for CSV. Never silently trust a rounded
// input on an older engine that cannot supply the original token.
function queryNumber(_key: string, value: unknown, context?: { source?: string }) {
	if (typeof value !== "number" || !Number.isFinite(value)) return value;
	const token = context?.source;
	if (!token) throw new Error("Use decimal strings for query amounts in this browser.");
	const printed = String(value);
	return token === printed || decimalKey(token) === decimalKey(printed) ? value : token;
}

export async function upload(file: Blob, signal?: AbortSignal) {
	signal?.throwIfAborted();
	if (file.size > maxBytes) throw new Error("Select a CSV or query export up to 1 MiB.");
	const bytes = await file.arrayBuffer();
	signal?.throwIfAborted();
	const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
	// A refreshable query *result*, never a query plan or connection string.
	// The producing system, not this plugin, owns authorization and refresh.
	if (
		file.type === "application/json" ||
		("name" in file && typeof file.name === "string" && /\.json$/i.test(file.name))
	) {
		const result = parseSpec(text, queryNumber);
		if (result.kind !== "analysis" || result.sourceKind !== "query")
			throw new Error("Select a GenUI query result snapshot.");
		return result;
	}
	return parseCSV(text, new Date().toISOString());
}

// Only fixed explanations may cross the file boundary. Browser exceptions
// and parser diagnostics can contain local paths, column names or raw data.
export class SourceProblem extends Error {}

export async function readAuthorized(file: Reader, signal?: AbortSignal) {
	async function check() {
		signal?.throwIfAborted();
		const permission = await file.queryPermission({ mode: "read" });
		signal?.throwIfAborted();
		if (permission !== "granted")
			throw new SourceProblem("Read permission lost. Select the file again.");
	}
	try {
		await check();
		signal?.throwIfAborted();
		const blob = await file.getFile();
		await check();
		const data = await upload(blob, signal);
		await check();
		return data;
	} catch (error) {
		signal?.throwIfAborted();
		if (error instanceof SourceProblem) throw error;
		throw new SourceProblem("Cannot read this file. Check access and the CSV or query export format.");
	}
}

export function sameSource(current: Analysis, next: Analysis) {
	return next.source === current.source && JSON.stringify(next.columns) === JSON.stringify(current.columns);
}

export async function refresh({ current }: Review, file: Reader | undefined, paused: boolean, signal?: AbortSignal): Promise<Review> {
	if (!file) throw new Error("A snapshot cannot refresh.");
	const next = await readAuthorized(file, signal);
	signal?.throwIfAborted();
	if (!sameSource(current, next)) return { current, pending: next };
	if (!paused) return { current: next };
	return JSON.stringify(next.rows) === JSON.stringify(current.rows) ? { current } : { current, pending: next };
}

// Compare records as a multiset; a reorder isn't a deletion, and repeated
// records must be counted separately. No inferred identity column.
export function compareSnapshots(current: Analysis, next: Analysis) {
	const schemaChanged = JSON.stringify(current.columns) !== JSON.stringify(next.columns);
	const counts = new Map<string, number>();
	for (const row of current.rows) {
		const key = JSON.stringify(row);
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	let matched = 0;
	if (!schemaChanged)
		for (const row of next.rows) {
			const key = JSON.stringify(row);
			const remaining = counts.get(key);
			if (remaining) {
				counts.set(key, remaining - 1);
				matched++;
			}
		}
	return { schemaChanged, added: next.rows.length - matched, removed: current.rows.length - matched };
}
