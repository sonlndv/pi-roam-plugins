import { expect, test } from "vitest";
import { deliver, preview } from "../v2/round.ts";

const plan = { kind: "plan", title: "Publish", steps: [
	{ id: "A", title: "Post", detail: "Morning" }, { id: "B", title: "Review" },
] };
const decision = { kind: "decision", title: "Report", questions: [
	{ id: "Q", prompt: "Monthly?", options: [{ label: "Yes" }, { label: "No" }] },
] };
const spec = { kind: "mixed", title: "Combined", parts: [{ spec: decision, block: 0 }, { spec: plan, block: 1 }] };

test("clearing optional review edits before Submit does not silently include a plan", async () => {
	const fields = { "0:choice:Q": "Yes", "1:plan.note": "", "1:plan.note.A": "  ",
		"1:plan.edit.A": "Morning", "1:plan.edit.B": "", "1:plan.checked.A": "no" };
	const sent = [];
	await deliver(spec, JSON.stringify({ fields, revision: 0 }), async () => {}, async ({ parts }) => sent.push(...parts));
	expect(sent).toEqual(["Report\nQ: Yes"]);
	expect(preview(plan, { fields: { "legacy:offers": "Estimate", "plan.note.B": "" }, revision: 0 }).text)
		.toBe("Estimate");
});

test("optional review keeps intentional exclusions, removals, notes and explicit overrides", () => {
	const reply = (patch) => preview(spec, { fields: { "0:choice:Q": "Yes", ...patch }, revision: 0 }).text;
	expect(reply({ "1:plan.edit.A": "" })).toContain("Remove description");
	expect(reply({ "1:plan.include.B": "no" })).toContain("Exclude B: Review");
	expect(reply({ "1:plan.review": "yes" })).toContain("Include A: Post");
	expect(reply({ "1:plan.note.A": "Check" })).toContain("Note: Check");
	expect(reply({ "1:plan.note.A": "Check", "1:plan.review": "no" })).toBe("Report\nQ: Yes");
});
