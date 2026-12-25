import type { Cell } from "./types.ts";

type Expression = (row: Cell[]) => number | null;
export const formulaLimit = 256;

// Small arithmetic grammar. Token count bounds both parser depth and per-record work.
export function compileFormula(source: string, columns: string[]): Expression {
	if (source.length > formulaLimit) throw new Error("Keep the formula within 256 characters.");
	const tokens = source.match(/\[[^\[\]]+\]|\d+(?:\.\d+)?|\.\d+|\S/g) ?? [];
	if (tokens.length > 64) throw new Error("Use up to 64 tokens in a formula.");
	let at = 0;
	function atom(): Expression {
		const token = tokens[at++];
		if (token === "(") {
			const body = expression(0);
			if (tokens[at++] !== ")") throw new Error("Expected a closing parenthesis.");
			return body;
		}
		if (token === "-") {
			const term = atom();
			return (row) => {
				const n = term(row);
				return n === null ? null : -n;
			};
		}
		if (token?.startsWith("[") && token.endsWith("]")) {
			const i = columns.indexOf(token.slice(1, -1));
			if (i < 0) throw new Error(`Unknown column ${token}.`);
			return (row) => (typeof row[i] === "number" ? row[i] : null);
		}
		const n = Number(token);
		if (!Number.isFinite(n)) throw new Error("Expected a number, [Column] or parenthesis.");
		return () => n;
	}
	function expression(min: number): Expression {
		let left = atom();
		while (at < tokens.length) {
			const op = tokens[at];
			const priority = op === "+" || op === "-" ? 1 : op === "*" || op === "/" ? 2 : 0;
			if (priority <= min) break;
			at++;
			const first = left,
				second = expression(priority);
			left = (row) => {
				const a = first(row),
					b = second(row);
				if (a === null || b === null) return null;
				const result = op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : a / b;
				return Number.isFinite(result) ? result : null;
			};
		}
		return left;
	}
	const read = expression(0);
	if (at !== tokens.length) throw new Error("Use only numbers, [Column], parentheses and + − * /.");
	return read;
}
