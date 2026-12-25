import { expect, test } from "vitest";
import { deliver, preview, readRound, revise } from "../v2/round.ts";
import { lessons } from "./connected-reply.mjs";

test.each([false, true])("revision compares to the kept answer before chart loss (mixed: %s)", async (mixed) => {
	const card = {
		...lessons,
		questions: [{ ...lessons.questions[0], recommended: "Pass", reason: "Frequent use.", affects: ["Budget"] }],
		charts: [{ id: "usage", title: "Visits", supports: ["Q1"], table: false, points: [{ label: "May", value: 50 }] }],
	};
	const spec = mixed ? { kind: "mixed", title: "Reply", parts: [{ block: 3, spec: card }] } : card;
	const key = mixed ? "3:choice:Q1" : "choice:Q1";
	let saved = null;
	await deliver(spec, saved, async (_, after) => { saved = after; }, async () => {});
	card.charts[0].failed = true;
	const next = revise(readRound(saved), spec);
	expect(next.previous.text).toContain("Q1: Pass");
	expect(preview(spec, next).error).toContain("Q1"); // Current review still needs confirmation.
	const choose = (option) => preview(spec, { ...next, fields: { [key]: option } }).text;
	expect(choose("Pass")).not.toContain("Revisit");
	expect(choose("Pay per lesson")).toContain("Revisit after Q1: Budget");
});
