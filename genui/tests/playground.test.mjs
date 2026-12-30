import { expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Playground } from "../v2/playground.tsx";
import { samples } from "../v2/samples.ts";

const quick = JSON.parse(samples["Quick choice"]);
const render = source => renderToStaticMarkup(createElement(Playground, { source }));

test("quick previews allow a note or a deferral but not delivery", () => {
	const html = render(samples["Quick choice"]);
	for (const label of ["Add note", "Decide later"]) expect(html).toMatch(new RegExp(`<button(?![^>]*disabled)[^>]*>${label}</button>`));
	for (const label of ["Send Yes", "Send No"]) expect(html).toMatch(new RegExp(`<button[^>]*disabled[^>]*>${label}</button>`));
	expect(html).toContain("Restart");
});

test("incomplete single decisions stay inline and explain preview limits alongside validation", () => {
	const question = { ...quick.questions[0], lowRisk: false, sensitive: true };
	const html = render(JSON.stringify({ ...quick, questions: [question] }));
	expect(html).not.toMatch(/Round summary|Add overall note|Review reply/);
	expect(html).toContain("Choose an answer or defer Q1");
	expect(html).toMatch(/<button[^>]*disabled[^>]*>Send reply<\/button>/);
	expect(html).toContain("Preview only");
	expect(render(samples["v2 · Decisions"])).toContain("Round summary");
});

test("an invalid example still explains that changes are temporary", () => {
	const html = render("{");
	expect(html).toContain('role="alert"');
	expect(html).toContain("Preview only");
	expect(html).toContain("Restart");
});
