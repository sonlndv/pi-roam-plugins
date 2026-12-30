import { test, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Panel } from "../v2/panel.tsx";
import { report } from "./device-workflow.mjs";

// The browser journey resumes a fully answered Round. Also check a partial
// handoff, with a deferral immediately before a sensitive recommendation.
test("resuming a deferred Round jumps past the deferral without accepting sensitive advice", () => {
	const fields = { "choice:Q4": "Decide later", "note:Q1": "Kiểm tra quý" };
	const html = renderToStaticMarkup(createElement(Panel, {
		spec: report, round: { fields, revision: 0 }, library: {},
	}));
	expect(html).toContain("3 selected");
	expect(html).toContain("1 deferred");
	expect(html).toContain("1 unanswered · Go to question Q5");
	expect(html).toContain("1 note");
	expect(html).toMatch(/<button[^>]*disabled[^>]*>Send reply<\/button>/);
});

test("a completed Round with sensitive answers can submit directly without entering the editor", () => {
	const fields = { "choice:Q4": "Yes", "choice:Q5": "No" };
	const render = (props = {}) => renderToStaticMarkup(createElement(Panel, {
		spec: report, round: { fields, revision: 0 }, library: {}, ...props,
	}));
	const html = render();
	expect(html).toMatch(/<button(?![^>]*disabled)[^>]*>Send reply<\/button>/);
	expect(html).not.toContain('textarea aria-label="Reply to Pi"');
	expect(html).toContain('aria-label="Reply preview"');
	expect(html).toContain("Q5: No (discussion only, not authorization)");
	for (const props of [{ status: "Saving…" }, { unavailable: "No access" }, { round: {
		fields, revision: 0, edit: { text: "Old wording", base: "Earlier answers" },
	} }]) {
		expect(render(props)).toMatch(/<button[^>]*disabled[^>]*>Send reply<\/button>/);
	}
});
