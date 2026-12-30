import { test, expect } from "vitest";
import { validateAnalysis, explore, initialView, includeContext } from "../v2/analysis.ts";

const data = {
	kind: "analysis",
	title: "School costs",
	asOf: "2026-01-01",
	columns: ["School", "Cost", "Status", "Teacher"],
	rows: [
		["Oak", 0, "Paid", "Anh"],
		["Oak", null, "Pending", "Bao"],
		["Pine", 80, "Paid", "Chi"],
		["Oak", 150, "Cancelled", "Duong"],
	],
};

test("one filtered pivot drives bars, totals and underlying sorted records; missing is not zero", () => {
	expect(validateAnalysis(data)).toBeUndefined();
	const model = explore(data, {
		...initialView(data),
		group: "School",
		measure: "Cost",
		op: "mean",
		filter: { column: "Status", mode: "exclude", text: "cancel" },
		sort: "Cost",
		desc: true,
	});
	expect(model.total).toBe(40);
	expect(model.rows.map((r) => r.index)).toEqual([2, 0, 1]);
	expect(model.groups).toEqual([
		{ label: "Pine", count: 1, value: 80 },
		{ label: "Oak", count: 2, value: 0 },
	]);
	expect(model.missing).toBe(1);
	expect(validateAnalysis({ ...data, rows: [[1]] })).toBeTruthy();
	expect(validateAnalysis({ ...data, columns: ["Cost", "cost", "X", "Y"] })).toBeTruthy();
});

test("a bounded calculated measure preserves null, rejects unknowns, and never executes code", () => {
	const calc = (formula) => explore(data, { ...initialView(data), formula });
	expect(calc("([Cost] + 4) * -2").rows.map((r) => r.value)).toEqual([-8, null, -168, -308]);
	expect(calc("100 / [Cost]").groups[0].value).toBeCloseTo(2 / 3);
	expect(calc("1 / 0").total).toBeNull();
	expect(calc("[Cost] + [Teacher]").total).toBeNull();
	for (const expression of [
		"[Missing]",
		"Math.pow(1,2)",
		"this.constructor",
		"(".repeat(100) + "1" + ")".repeat(100),
		"1+".repeat(50) + "1",
		"1 /",
		"[Cost] 7",
	])
		expect(() => calc(expression)).toThrow();
});

import { editView, readView, undoView, instruction } from "../v2/analysis-view.ts";

test("repeating reset on an already reset view leaves Undo pointing to the last actual change", () => {
	const sorted = { ...initialView(data), sort: "Cost" };
	let fields = editView(data, {}, sorted);
	for (let i = 0; i < 2; i++) {
		const reset = instruction(data, readView(data, fields), "reset view");
		fields = { ...fields, ...editView(data, fields, reset) };
		expect(readView(data, fields)).toEqual(initialView(data));
	}
	expect(readView(data, undoView(fields))).toEqual(sorted);
});

test("an explicit instruction and controls have identical, reversible results across presentations", () => {
	const original = structuredClone(data);
	const current = { ...initialView(data), group: "Status" };
	const fields = editView(data, {}, current);
	const next = instruction(data, current, "Group by school and exclude cancellations");
	const expanded = { ...fields, ...editView(data, fields, next) };
	const inline = readView(data, JSON.parse(JSON.stringify(expanded)));
	expect(explore(data, inline).groups).toEqual([
		{ label: "Oak", count: 2, value: 0 },
		{ label: "Pine", count: 1, value: 80 },
	]);
	const changed = { ...expanded, ...editView(data, expanded, { ...inline, formula: "[Cost] + 10" }) };
	expect(explore(data, readView(data, changed)).total).toBe(100);
	expect(readView(data, { ...changed, ...undoView(changed) })).toEqual(inline);
	expect(readView(data, { ...expanded, ...undoView(expanded) })).toEqual(current);
	expect(instruction(data, current, "group cost by school")).toEqual({ ...current, group: "School" });
	expect(() => instruction(data, current, "Why did this school’s costs rise?")).toThrow();
	expect(() => instruction(data, current, "Group by school?")).toThrow();
	expect(data).toEqual(original);
});

import { prepareView, confirmView } from "../v2/analysis-view.ts";

test("named view reuse requires confirmation for every rename, including inside calculations", () => {
	const from = { ...data, columns: ["School", "Cost", "Status", "Teacher"], rows: [["A", 10, "open", 4]] };
	const view = { ...initialView(from), group: "Teacher", formula: "[Cost] / [Teacher]" };
	const saved = editView(from, {}, view)["analysis:view"];
	expect(prepareView(from, saved).missing).toEqual([]);
	expect(confirmView(from, saved, new Map())).toEqual(view);
	const renamed = { ...from, columns: ["School", "Cost", "Status", "Employee Name"] };
	const mapping = prepareView(renamed, saved);
	expect(mapping.missing).toEqual([
		{ name: "Teacher", suggestion: "Employee Name", effects: ["grouping", "[Cost] / [Teacher]"] },
	]);
	expect(() => confirmView(renamed, saved, new Map())).toThrow();
	expect(JSON.parse(saved)).toEqual(view);
	const accepted = confirmView(renamed, saved, new Map([["Teacher", "Employee Name"]]));
	expect(accepted.formula).toBe("[Cost] / [Employee Name]");
	expect(explore(renamed, accepted).total).toBe(2.5);
	expect(() => prepareView(from, '{"source":"/etc"}')).toThrow();
});

import { analysisReply, includeContext } from "../v2/analysis.ts";

test("Ask Pi includes only the explicit, fixed selection and definitions; exploration alone cannot submit", () => {
	const view = {
		...initialView(data),
		formula: "[Cost] * 2",
		filter: { column: "Status", mode: "exclude", text: "cancel" },
	};
	const draft = editView(data, {}, view);
	expect(analysisReply(data, draft).error).toBeTruthy();
	const question = { ...draft, "analysis:question": "Why this jump?" };
	expect(analysisReply(data, question).text).toBe("School costs\nWhy this jump?");
	const fields = { ...question, ...includeContext(data, view, [2]) };
	const reply = analysisReply({ ...data, rows: [] }, fields);
	expect(reply.error).toBeUndefined();
	for (const item of ["Chi", "Pine", "cancel", "[Cost] * 2", "160", "2026-01-01", "Why this jump?"])
		expect(reply.text).toContain(item);
	for (const item of ["Duong", "Anh", "Bao", "Oak"]) expect(reply.text).not.toContain(item);
	expect(() => includeContext(data, view, [3])).toThrow();
	expect(() => includeContext(data, view, [999])).toThrow();
});

test("after a file schema change, confirming a repair works without discarding the original view", () => {
	const fields = editView(data, {}, { ...initialView(data), group: "Teacher" });
	const other = { ...data, columns: ["School", "Cost", "Status", "Employee Name"] };
	expect(() => readView(other, fields)).toThrow();
	const fixed = confirmView(other, fields["analysis:view"], new Map([["Teacher", "Employee Name"]]));
	const patch = editView(other, fields, fixed);
	expect(readView(other, patch).group).toBe("Employee Name");
	expect(readView(data, undoView(patch)).group).toBe("Teacher");
});

test("a command can calculate a numeric measure and include the definition even in a count pivot", () => {
	const calculated = instruction(data, initialView(data), "Calculate [Cost] / 2");
	expect(explore(data, calculated).total).toBe(115);
	expect(() => instruction(data, calculated, "Calculate [Teacher] + read()")).toThrow();
	const fields = includeContext(data, { ...calculated, op: "count" }, [2]);
	expect(analysisReply(data, fields).text).toContain("[Cost] / 2");
});
test("a cross-tab keeps missing combinations distinct from zero, and recomputes averages from source records", () => {
	const spec = {
		...data,
		rows: [
			["A", 0, "Closed"],
			["B", 6, "Open"],
			["B", 4, "Closed"],
			["B", 2, "Closed"],
		],
		columns: ["School", "Cost", "Status"],
	};
	const fields = editView(spec, {}, { ...initialView(spec), op: "mean", split: "Status" });
	const view = readView(spec, fields);
	const result = explore(spec, view);
	expect(result.pivot.columns).toEqual(["Closed", "Open"]);
	expect(result.pivot.cells).toEqual([
		[0, null],
		[3, 6],
	]);
	expect(result.groups[1].value).toBe(4);
	expect(result.total).toBe(3);
	expect(includeContext(spec, view, [])["analysis:context"]).toContain("across Status");
});

test("pivot requests work across renamed columns, with bounded cardinality and no implicit remapping", () => {
	const view = instruction(data, initialView(data), "Average Cost by School across Status");
	expect(view).toMatchObject({ op: "mean", measure: "Cost", group: "School", split: "Status" });
	const saved = JSON.stringify(view);
	const renamed = { ...data, columns: ["School", "Cost", "State", "Teacher"] };
	expect(prepareView(renamed, saved).missing[0].effects).toEqual(["pivot columns"]);
	expect(() => confirmView(renamed, saved, new Map())).toThrow();
	expect(confirmView(renamed, saved, new Map([["Status", "State"]])).split).toBe("State");
	expect(explore({ ...data, rows: Array.from({ length: 41 }, (_, i) => ["A", 0, i, "Sam"]) }, view).pivot).toBeNull();
	expect(instruction(data, view, "Pivot by teacher across school")).toMatchObject({
		group: "Teacher",
		split: "School",
		op: "mean",
	});
	expect(() => instruction(data, view, "Average Cost by School across Status?")).toThrow();
});

test("freezing selected records does not read unrelated rows to build a pivot", () => {
	const view = {
		...initialView(data),
		group: "School",
		split: "Status",
		sort: "Cost",
		formula: "[Cost] * 2",
		filter: { column: "Status", mode: "exclude", text: "cancel" },
	};
	const snapshot = { ...data, rows: data.rows.slice() };
	Object.defineProperty(snapshot.rows, 1, {
		get() { throw new Error("unselected row was read"); },
	});
	const frozen = includeContext(snapshot, view, [2, 0, 2]);
	expect(frozen).toEqual(includeContext(data, view, [2, 0, 2]));
	expect(frozen["analysis:context"]).toContain('#3 ["Pine",80,"Paid","Chi"] → 160');
	expect(frozen["analysis:context"].match(/#3 /g)).toHaveLength(1);
	expect(frozen["analysis:selected"]).toBe("[2,0,2]");
	for (const index of [-1, 0.5, 3, 4])
		expect(() => includeContext(snapshot, view, [index])).toThrow("Choose only records");
	for (const filter of [
		{ column: "", mode: "contains", text: "pine" },
		{ column: "Status", mode: "active", text: "" },
	]) {
		expect(includeContext(snapshot, { ...view, filter }, [2])["analysis:context"]).toContain("#3 ");
		expect(() => includeContext(snapshot, { ...view, filter }, [3])).toThrow("Choose only records");
	}
});
