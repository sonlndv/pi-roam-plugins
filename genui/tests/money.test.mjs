import { test, expect } from "vitest";
import { explore, initialView, includeContext } from "../v2/analysis.ts";
import { editView, readView, instruction, undoView } from "../v2/analysis-view.ts";
import { parseCSV } from "../v2/analysis-source.ts";

const ledger = {
	kind: "analysis", title: "Accounts", columns: ["Account", "Amount", "Period"],
	rows: [["A", 0.1, "Q1"], ["A", 0.2, "Q1"], ["B", "9007199254740993.07", "Q2"],
		["B", "-0.04", "Q2"], ["C", null, "Q1"]],
};
const view = { ...initialView(ledger), split: "Period", op: "money" };

test("money sums keep two decimals beyond safe integers, with empty pivot cells distinct from zero", () => {
	const model = explore(ledger, view);
	expect(model.total).toBe("9007199254740993.33");
	expect(model.groups.map(g => g.value)).toEqual(["0.30", "9007199254740993.03", null]);
	expect(model.pivot.cells).toEqual([["0.30", null], [null, "9007199254740993.03"], [null, null]]);
	expect(model.missing).toBe(1);
	expect(explore(ledger, { ...view, sort: "Amount", desc: true }).total).toBe(model.total);
});

test("invalid amounts invalidate their totals rather than silently rounding or reducing the balance", () => {
	for (const bad of [1.005, "1.999", "EUR 24", true, 9007199254740992, "9".repeat(41)]) {
		const data = { ...ledger, rows: [["A", 2, "Q1"], ["A", bad, "Q1"], ["B", "-0.50", "Q2"]] };
		const result = explore(data, view);
		expect(result.total).toBeNull();
		expect(result.invalidAmounts).toBe(1);
		expect(result.pivot.cells).toEqual([[null, null], [null, "-0.50"]]);
		expect(explore(data, { ...view, filter: { column: "Account", mode: "contains", text: "B" } }).total).toBe("-0.50");
	}
});

test("CSV ingestion preserves large amounts and exposes sub-cent input, even when Number would round it away", () => {
	const data = parseCSV("Account,Amount,Period\nA,9007199254740991.01,Q1\nA,0.20,Q1\nA,-9007199254740991.00,Q1", "now");
	expect(explore(data, view).total).toBe("0.21");
	const bad = parseCSV("Account,Amount,Period\nB,1.00000000000000001,Q2", "now");
	expect(explore(bad, view).invalidAmounts).toBe(1);
});

test("sorting a money measure compares the actual amounts, not a numeric/text type or a rounded Number", () => {
	const rows = ["9007199254740993.99", "10.02", 11, "2.11", "9007199254740993.98", null].map(x => ["A", x, "Q1"]);
	const order = desc => explore({ ...ledger, rows }, { ...view, sort: "Amount", desc }).rows.map(r => r.index);
	expect(order(false)).toEqual([3, 1, 2, 4, 0, 5]);
	expect(order(true)).toEqual([0, 4, 2, 1, 3, 5]);
});

test("saved money views survive undo and grouping and cannot silently apply floating-point formulas", () => {
	const saved = editView(ledger, {}, view);
	expect(readView(ledger, saved)).toEqual(view);
	expect(readView(ledger, undoView(saved))).toEqual(initialView(ledger));
	expect(instruction(ledger, view, "Pivot amount by account across period").op).toBe("money");
	expect(includeContext(ledger, view, [])["analysis:context"]).toContain("Exact money sum of [Amount]");
	expect(() => editView(ledger, {}, { ...view, formula: "[Amount] / 3" })).toThrow(/formula/i);
	expect(() => instruction(ledger, view, "Calculate [Amount] / 3")).toThrow(/formula/i);
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisEditor } from "../v2/analysis-editor.tsx";

test("editor offers exact sums, keeps every displayed cent and explains unavailable balances", () => {
	const fields = editView(ledger, {}, view);
	const render = rows => renderToStaticMarkup(createElement(AnalysisEditor, {
		spec: { ...ledger, rows }, fields, library: {},
	}));
	const html = render(ledger.rows);
	expect(html).toContain("Money sum (exact)");
	expect(html).toContain(">9007199254740993.33<");
	expect(html).toContain(">0.30<");
	expect(html).not.toContain("NaN");
	expect(render([["A", "3.333", "Q1"]])).toContain("1 invalid amount");
});

test("CSV keeps small measurements numeric in ordinary views while rejecting fractions of a cent", () => {
	const data = parseCSV("Account,Amount,Period\nA,0.0000001,Q1\nA,0.0000002,Q1", "now");
	expect(explore(data, initialView(data)).total).toBe(0.0000003);
	expect(explore(data, view).invalidAmounts).toBe(2);
});

import { upload } from "../v2/analysis-source.ts";

test("query uploads validate original JSON digits before reporting exact totals", async () => {
	const query = { ...ledger, sourceKind: "query", source: "Ledger", asOf: "today",
		rows: [["A", "TOKEN", "Q1"], ["B", 1.25, "Q2"]] };
	const snapshot = token => upload(new Blob([JSON.stringify(query).replace('"TOKEN"', token)], { type: "application/json" }));
	for (const token of ["35184372088832.001", "1.00000000000000001", "-100000000000000001e-17", "1e-400"]) {
		const data = await snapshot(token);
		const model = explore(data, view);
		expect(model.total, token).toBeNull();
		expect(model.invalidAmounts).toBe(1);
		expect(model.groups[1].value).toBe("1.25");
	}
	for (const token of ["1.50", "150e-2", "1.5000000000000000000"]) {
		const data = await snapshot(token);
		expect(data.rows[0][1]).toBe(1.5);
		expect(explore(data, view).total).toBe("2.75");
	}
});

test("round-tripping large CSV decimals stay numeric in sums, means and formulas without losing exact cents", () => {
	const n = 2 ** 46;
	const data = parseCSV("Account,Amount,Period\nA,70368744177664.00,Q1\nB,-70368744177664.25,Q1", "now");
	expect(data.rows.map(row => row[1])).toEqual([n, -n - 0.25]);
	const normal = initialView(data);
	expect(explore(data, normal).total).toBe(-0.25);
	expect(explore(data, { ...normal, op: "mean" }).total).toBe(-0.125);
	expect(explore(data, { ...normal, formula: "[Amount] * 2" }).total).toBe(-0.5);
	expect(explore(data, view).total).toBe("-0.25");
	expect(explore({ ...ledger, rows: [[ "A", n, "Q1" ]] }, view).invalidAmounts).toBe(1);
});
