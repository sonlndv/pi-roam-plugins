import { expect, test } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Panel } from "../v2/panel.tsx";
import { samples } from "../v2/samples.ts";

function show(name, patch = {}, inline = false) {
	return renderToStaticMarkup(createElement(Panel, {
		spec: JSON.parse(samples[name]),
		inline,
		round: { revision: 0, fields: {}, ...patch },
		status: "",
		busy: false,
		queued: false,
	}));
}

test("a recommendation is selected, not evidence the person answered or sent", () => {
	const html = show("Quick choice");
	expect(html).toContain("Yes");
	expect(html).toContain("Send reply");
	expect(html).toContain("Review reply");
	expect(html).not.toContain("1 answered");
	expect(html).not.toContain("0 notes");
	expect(html).toContain("Add overall note");
	expect(show("Quick choice", {}, true)).not.toContain("Add overall note");
	expect(show("Quick choice", { fields: { "round:note": "Already here" } }, true)).toContain("Already here");
	expect(show("Connected answer")).toContain("Add overall note");
});

test("editing is local, sending and revision are explicit in both footers", () => {
	for (const name of ["v2 · Plan review", "v2 · Decisions"]) {
		expect(show(name)).toContain("Send reply");
		expect(show(name, { revision: 1 })).toContain("Send revised reply");
		expect(show(name)).not.toMatch(/Submit|Edit &amp; submit/);
	}
	expect(show("v2 · Plan review")).toContain("Edit reply");
});