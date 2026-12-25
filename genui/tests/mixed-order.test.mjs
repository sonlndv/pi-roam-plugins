import { expect, test } from "vitest";
import { explore, initialView } from "../v2/analysis.ts";

test("mixed codes sort by type then value, with missing entries last in either direction", () => {
	const cases = [[10, "11A", 2], [2, 10, "11A"], ["11A", 2, 10]];
	for (const codes of [...cases, ...cases.map((seq) => seq.toReversed())]) {
		const rows = [null, ...codes, false, true, "A", -3].map((code) => [code, 1]);
		const data = { kind: "analysis", title: "Codes", columns: ["Code", "Units"], rows };
		const sort = (desc) => explore(data, { ...initialView(data), sort: "Code", desc }).rows.map(r => r.cells[0]);
		expect(sort(false)).toEqual([-3, 2, 10, "11A", "A", false, true, null]);
		expect(sort(true)).toEqual([true, false, "A", "11A", 10, 2, -3, null]);
	}
});
