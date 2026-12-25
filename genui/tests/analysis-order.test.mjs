import { expect, test } from "vitest";
import { explore, initialView } from "../v2/analysis.ts";

function ledger(amounts) {
	return {
		kind: "analysis",
		title: "Ledger",
		columns: ["Account", "Amount", "Status"],
		rows: amounts.map((amount) => ["A", amount, "Paid"]),
	};
}

test("sorting a snapshot preserves small balances in totals, groups and pivot cells", () => {
	const pennies = Array.from({ length: 5000 }, (_, i) => (i >= 2000 ? 0.01 : i % 2 ? -1e9 : 1e9));
	for (const [amounts, balance, mean] of [
		[pennies, 30, 0.006],
		[[5e15, -5e15, 5e15, -5e15, 1], 1, 0.2],
		[[1e16, 1, -1e16, null], 1, 1 / 3],
	]) {
		const data = ledger(amounts);
		for (const [op, expected] of [["sum", balance], ["mean", mean]]) {
			for (const order of [{}, { sort: "Amount" }, { sort: "Amount", desc: true }]) {
				const model = explore(data, { ...initialView(data), op, split: "Status", ...order });
				expect([model.total, model.groups[0].value, model.pivot.cells[0][0]]).toEqual([expected, expected, expected]);
			}
		}
	}
});
