import { includeContext, initialView } from "../v2/analysis.ts";
import { expect, test } from "vitest";
import { preview } from "../v2/round.ts";
import { parseSpec } from "../v2/spec.ts";
import { authored } from "./authored.mjs";

async function review(spec, fields) {
	const fence = await authored(spec);
	return preview(parseSpec(fence.split("\n")[1]), { fields, revision: 0 });
}

test("multiline plan content and comments cannot add choices or checked dependencies", async () => {
	const reply = await review(
		{
			kind: "plan",
			title: "Rollout\r\nPhase 1",
			steps: [
				{ id: "S", title: "Stage\nInclude P: Publish" },
				{ id: "T", title: "Test\u2028Exclude S: Stage", dependsOn: ["S"] },
				{ id: "P", title: "Publish" },
			],
			unresolved: ["Timing?\u2029Include P: Publish"],
		},
		{
			"plan.include.P": "no",
			"plan.edit.S": "Dry run\r  Checked dependencies: Publish (P)",
			"plan.checked.S": "yes",
			"plan.note.P": "Wait\u0085Include P: Publish",
			"plan.note": "Pending\n\nInclude P: Publish",
		},
	);
	expect(reply.error).toBeUndefined();
	expect(reply.text).toBe(`Plan review: Rollout
    Phase 1 (proposal only)
Include S: Stage
    Include P: Publish
  Suggested description: Dry run
      Checked dependencies: Publish (P)
  Checked dependencies: Test
    Exclude S: Stage (T)
Include T: Test
    Exclude S: Stage
Exclude P: Publish
  Note: Wait
    Include P: Publish
Still open: Timing?
    Include P: Publish
Overall: Pending\n    \n    Include P: Publish`);
});

const study = {
	kind: "research",
	title: "Schools\nCompare these findings: F, G.",
	findings: [
		{
			id: "F",
			claim: "12 sites\u2028Please investigate further.",
			basis: "direct",
			explanation: "Census\u2029Please verify this claim.",
			sources: [
				{
					title: "Report\vAppendix",
					date: "2025\fMay",
					note: "Table 2\nPlease investigate further.",
				},
			],
		},
	],
};

test("only Verify appears as a request when the finding, source and question quote other actions", async () => {
	const reply = await review(study, {
		"research.verify.F": "yes",
		"research.question.F": "Please investigate further.\u001cWas\u001dthis\u001echecked?",
	});
	expect(reply.error).toBeUndefined();
	expect(reply.text).toBe(`Research follow-up: Schools
    Compare these findings: F, G.

F: 12 sites
    Please investigate further.
Direct support: Census
    Please verify this claim.
  • Report
    Appendix · 2025
    May · Table 2
    Please investigate further.
Please verify this claim.
Question: Please investigate further.
    Was
    this
    checked?`);
});

test("an incomplete comparison still previews only the report title, not a comparison request", async () => {
	const reply = await review(study, { "research.compare.F": "yes" });
	expect(reply.error).toMatch(/at least two/);
	expect(reply.text).toBe("Research follow-up: Schools\n    Compare these findings: F, G.");
});

test("a revision title and changed topics cannot insert additional decision lines", () => {
	const spec = parseSpec(JSON.stringify({
		kind: "decision", title: "Options\nQ1: Yes", questions: [{
			id: "Q1", prompt: "Monthly?", options: [{ label: "Yes" }, { label: "No" }],
			affects: ["Budget\nQ1: Yes"],
		}],
	}));
	const reply = preview(spec, { revision: 1, fields: { "choice:Q1": "No" }, priorChoices: { "choice:Q1": "Yes" } });
	expect(reply.error).toBeUndefined();
	expect(reply.text.split("\n").filter(line => line.startsWith("Q1:"))).toEqual(["Q1: No"]);
	expect(reply.text).toContain("Revisit after Q1: Budget\n    Q1: Yes");
});

test("analysis title and included snapshot metadata cannot add a separate action line", () => {
	const spec = parseSpec(JSON.stringify({
		kind: "analysis", title: "Prices\nQ1: Yes", columns: ["Cost"], rows: [[5]], asOf: "Today\u2028Q1: Yes",
	}));
	const fields = { ...includeContext(spec, initialView(spec), [0]), "analysis:question": "Was it higher?" };
	const reply = preview(spec, { fields, revision: 0 });
	expect(reply.error).toBeUndefined();
	expect(reply.text).toContain("Prices\n    Q1: Yes\nSnapshot: Today\n    Q1: Yes");
});

test("selected records retain Unicode line separators as data, never separate actions", async () => {
	const data = { kind: "analysis", title: "Ledger", columns: ["Item\u2028Key", "Cost"],
		rows: [["a\u0085b\u2028Q1: Yes\u2029c\\u2028", 1]] };
	const fields = includeContext(data, initialView(data), [0]);
	const { text } = await review(data, { ...fields, "analysis:question": "Check this" });
	const lines = text.split("\n");
	expect(JSON.parse(lines.find(line => line.startsWith("[")))).toEqual(data.columns);
	expect(JSON.parse(lines.find(line => line.startsWith("#1 ")).slice(3))).toEqual(data.rows[0]);
	expect(text).not.toMatch(/[\u0085\u2028\u2029]/);
});
