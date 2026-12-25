import { test, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalysisEditor } from "../v2/analysis-editor.tsx";
import { initialView } from "../v2/analysis.ts";
import { editView } from "../v2/analysis-view.ts";

test("inline and expanded editor render the same filtered chart, metric and exact table without submitting", () => {
	const spec = {
		kind: "analysis",
		title: "Spend",
		columns: ["Trường", "Cost"],
		rows: [
			["Đà Nẵng", 20],
			["Excluded", 1],
			["Đà Nẵng", 30],
		],
	};
	const fields = editView(
		spec,
		{},
		{ ...initialView(spec), formula: "[Cost] * 2", filter: { mode: "exclude", column: "Trường", text: "Excluded" } },
	);
	function render(draft) {
		const never = () => {
			throw new Error("Unexpected write");
		};
		return renderToStaticMarkup(
			createElement(AnalysisEditor, { spec, fields: draft, library: {}, change: never, saveView: never }),
		);
	}
	const html = render(fields);
	expect(html).toContain("Đà Nẵng");
	expect(html).toContain(">100<");
	expect(html).toContain(">60<");
	expect(html).not.toContain(">Excluded<");
	expect(html).not.toContain("<form");
	expect(html).toContain("Ask Pi");
	expect(render({ ...fields })).toContain(">100<");
});

test("saved view names and all editing paths are reachable by labeled controls", () => {
	const spec = { kind: "analysis", title: "Test", columns: ["School", "Cost"], rows: [["Oak", 40]] };
	const library = { "analysis:Quarterly": JSON.stringify(initialView(spec)) };
	const html = renderToStaticMarkup(createElement(AnalysisEditor, { spec, fields: {}, library }));
	for (const label of [
		"Quarterly",
		"Group by",
		"Measure",
		"Filter",
		"Sort by",
		"Formula",
		"Change this view",
		"Save view",
	])
		expect(html).toContain(label);
});

test("a supplied snapshot needs no browser capability, and a draft pins the review", () => {
	const spec = {
		kind: "analysis",
		title: "Test",
		source: "Authorized query result",
		asOf: "Monday",
		columns: ["Cost"],
		rows: [[50]],
	};
	const html = renderToStaticMarkup(
		createElement(AnalysisEditor, { spec, fields: { "analysis:question": "Please check" }, library: {} }),
	);
	expect(html).toContain("Monday");
	expect(html).toContain("Review snapshot");
	expect(html).toContain("Authorized query result");
	expect(html).toContain('type="file"');
	expect(html).not.toContain("Live view");
});

test("exploration leaves the primary submission action to its parent", () => {
	const spec = { kind: "analysis", title: "Spend", columns: ["Cost"], rows: [[0]] };
	const html = renderToStaticMarkup(createElement(AnalysisEditor, { spec, fields: {}, library: {} }));
	expect(html.includes('data-hierarchy="primary"')).toBe(false);
	expect(html.includes('type="submit"')).toBe(false);
});

test("monitoring recommends a connection but never labels static rows as live", () => {
	const spec = { kind: "analysis", title: "System load", purpose: "monitoring", columns: ["Requests"], rows: [[25]] };
	const html = renderToStaticMarkup(createElement(AnalysisEditor, { spec, fields: {}, library: {} }));
	expect(html).toContain("Snapshot");
	expect(html).toContain("Live monitoring requested");
	expect(html).not.toContain("Live view");
});
