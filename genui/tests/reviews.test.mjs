import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PlanEditor, ResearchEditor } from "../v2/review-editors.tsx";
import { expect, test } from "vitest";
import { planReply, researchReply, validatePlan, validateResearch } from "../v2/reviews.ts";

const schema = { id: "S", title: "Schema" };
const api = { id: "A", title: "API", detail: "Read only", dependsOn: ["S"] };
const dashboard = { id: "D", title: "Dashboard", dependsOn: ["A"] };
const docs = { id: "H", title: "Documentation" };
const plan = { kind: "plan", title: "Rollout", steps: [schema, api, dashboard, docs] };

test("both proposals must have unambiguous step references and an acyclic dependency graph", () => {
	expect(validatePlan({ ...plan, steps: [dashboard, api, schema] })).toBeUndefined();
	for (const steps of [
		[schema, schema],
		[dashboard],
		[schema, { ...api, dependsOn: ["S", "S"] }],
		[{ ...schema, dependsOn: ["D"] }, api, dashboard],
	]) {
		expect(validatePlan({ ...plan, steps })).toBeTruthy();
		expect(validatePlan({ ...plan, previous: steps })).toBeTruthy();
	}
});

test("exclusion blocks direct and indirect dependents without losing their notes or touching independent steps", () => {
	const fields = {
		"plan.include.S": "no",
		"plan.note.A": "Keep GET",
		"plan.note.D": "Need totals",
		"plan.note.H": "   ",
		"plan.note": "Before launch",
	};
	const blocked = planReply(plan, fields);
	expect(blocked.error).toMatch(/Schema.*API.*Dashboard/);
	expect(blocked.error).not.toContain("Documentation");
	expect(blocked.text).not.toMatch(/approved|accepted|completed|execute/i);
	const resolved = planReply(
		{ ...plan, steps: [docs, dashboard, api, schema] },
		{
			...fields,
			"plan.include.A": "no",
			"plan.include.D": "no",
		},
	);
	expect(resolved.error).toBeUndefined();
	expect(resolved.text).toContain("Rollout");
	expect(resolved.text).toMatch(/Exclude D: Dashboard\n  Note: Need totals/);
	expect(resolved.text).toMatch(/Exclude A: API\n  Note: Keep GET/);
	expect(resolved.text).toContain("Include H: Documentation");
	expect(resolved.text).toContain("Before launch");
	expect(resolved.text.match(/  Note:/g)).toHaveLength(2);
	expect(planReply(plan, { ...fields, "plan.include.S": "yes" }).error).toBeUndefined();
});

const revision = {
	...plan,
	previous: plan.steps,
	steps: [schema, { ...api, detail: "Writes too" }, docs],
	unresolved: ["What about local time?"],
};

test("a suggested description change needs explicit dependency review and remains a proposal", () => {
	const fields = { "plan.edit.S": "Use UUIDs" };
	const before = planReply(plan, fields);
	expect(before.error).toMatch(/Schema.*API.*Dashboard/);
	expect(before.text).not.toMatch(/accepted|approved/i);
	const reviewed = planReply(plan, { ...fields, "plan.checked.S": "yes" });
	expect(reviewed.error).toBeUndefined();
	expect(reviewed.text).toContain("Suggested description: Use UUIDs");
	expect(reviewed.text).toMatch(/Checked.*API.*Dashboard/);
	expect(planReply(plan, { "plan.edit.A": "" }).text).toContain("Remove description");
	expect(planReply({ ...revision, steps: [...revision.steps, dashboard] }, {}).error).toMatch(/API.*Dashboard/);
	const revised = planReply(revision, { "plan.note.D": "Not about the docs" });
	expect(revised.text).not.toContain("Not about the docs");
	expect(revised.text).toContain("Still open: What about local time?");
});

const total = {
	id: "total",
	claim: "How many schools?",
	basis: "conflicting",
	explanation: "The sources disagree on which campuses count.",
	sources: [
		{ title: "Census", date: "2025-06-13", note: "Counts 120", url: "https://example.org/census" },
		{ title: "Registry", date: "2025-07-01", note: "Counts 137" },
	],
};
const price = { id: "price", claim: "Seat cost", basis: "unknown", explanation: "No rate sheet", sources: [] };
const report = { kind: "research", title: "Schools", findings: [total, price] };

test("validate evidence and links before rendering, allowing explicit unknowns without citations", () => {
	const invalid = (finding) => expect(validateResearch({ ...report, findings: [finding, price] })).toBeTruthy();
	expect(validateResearch(report)).toBeUndefined();
	invalid(price);
	invalid({ ...total, basis: "97%" });
	invalid({ ...total, sources: [total.sources[0]] });
	invalid({ ...total, basis: "direct", sources: [] });
	for (const url of [
		"data:text/plain,oops",
		"javascript:alert(1)",
		"//elsewhere",
		"http://example.com",
		"https://",
		"https://a@example.com",
		"https://x\\other",
		"https://a\nb.test",
	]) {
		invalid({ ...total, sources: [{ title: "Broken", url }, total.sources[0]] });
	}
});

test("questions and investigation requests target only the selected claim with both dated sources", () => {
	expect(researchReply(report, { "research.question.price": "  " }).error).toBeTruthy();
	for (const action of ["challenge", "verify", "investigate", "question"]) {
		const result = researchReply(report, {
			[`research.${action}.total`]: action === "question" ? "Why the difference?" : "yes",
		});
		expect(result.error).toBeUndefined();
		expect(result.text).toMatch(action === "question" ? /Why the difference\?/ : new RegExp(action, "i"));
		for (const phrase of [
			"Schools",
			"total",
			total.claim,
			"Conflicting evidence",
			total.explanation,
			"Census",
			"Counts 120",
			"2025-06-13",
			"https://example.org/census",
			"Registry",
			"Counts 137",
			"2025-07-01",
		]) {
			expect(result.text).toContain(phrase);
		}
		expect(result.text).not.toMatch(/Seat cost|No rate sheet|verified|false|confirmed/i);
	}
});

test("comparison needs at least two selected findings and preserves action targeting", () => {
	const fields = { "research.compare.total": "yes" };
	expect(researchReply(report, fields).error).toMatch(/two/);
	const result = researchReply(report, { ...fields, "research.compare.price": "yes", "research.verify.price": "yes" });
	expect(result.error).toBeUndefined();
	expect(result.text).toMatch(/Compare.*total.*price/);
	expect(result.text).toMatch(/Seat cost\nUnknown: No rate sheet\nPlease verify/);
	expect(result.text.match(/Counts 137/g)).toHaveLength(1);
});

function render(Editor, spec, fields = {}) {
	return renderToStaticMarkup(
		createElement(Editor, {
			spec,
			fields,
			library: {},
			change: () => {
				throw new Error("A preview cannot change answers");
			},
			saveView: () => {},
		}),
	);
}

test("revised proposal surfaces changes, old descriptions, removed steps and unresolved comments before unchanged steps", () => {
	const spec = { ...revision, steps: [...revision.steps, { id: "T", title: "Kiểm thử" }] };
	const html = render(PlanEditor, spec, { "plan.note.A": "Keep GET", "plan.include.S": "no" });
	expect(html).toMatch(/Changed[^<]*A: API/);
	expect(html).toContain("Read only");
	expect(html).toContain("Writes too");
	expect(html).toMatch(/Removed[^<]*D: Dashboard/);
	expect(html).toMatch(/Added[^<]*T: Kiểm thử/);
	expect(html).toContain("What about local time?");
	expect(html).toContain("Keep GET");
	expect(html).toContain("Restore Schema");
	expect(html).toMatch(/<details[^>]*><summary>Unchanged/);
	expect(html).not.toMatch(/<form|type="submit"|approved|accepted/i);
});

test("findings keep inspectable evidence, limitations and comparison next to controlled follow-ups", () => {
	const html = render(ResearchEditor, report, {
		"research.compare.total": "yes",
		"research.compare.price": "yes",
		"research.challenge.total": "yes",
		"research.question.price": "Any discounts?",
	});
	for (const phrase of [
		total.claim,
		total.explanation,
		"Conflicting evidence",
		"2025-06-13",
		"2025-07-01",
		"Counts 120",
		"Counts 137",
		"No rate sheet",
		"Challenge",
		"Verify",
		"Investigate further",
		"Any discounts?",
		"Comparison",
		'href="https://example.org/census"',
		'rel="noopener noreferrer"',
	]) {
		expect(html).toContain(phrase);
	}
	expect(html).toMatch(/<details><summary>Sources/);
	expect(html).not.toMatch(/<form|type="submit"|verified|confirmed/i);
});

test("IDs must visibly distinguish steps and findings, while literal object property names work", () => {
	for (const id of [" ", "S\u200b", "S\na"]) {
		expect(validatePlan({ ...plan, steps: [schema, { ...docs, id }] })).toBeTruthy();
		expect(
			validateResearch({
				...report,
				findings: [
					{ ...total, id: "S" },
					{ ...price, id },
				],
			}),
		).toBeTruthy();
	}
	const safe = { ...plan, steps: [{ ...docs, id: "__proto__" }] };
	expect(validatePlan(safe)).toBeUndefined();
	expect(planReply(safe, { "plan.note.__proto__": "Translate" }).text).toContain("Note: Translate");
	expect(planReply(plan, { "plan.include.S": "invalid" }).error).toBeTruthy();
});

test("the diff identifies moved steps, ignoring shifts due only to removals", () => {
	const moved = render(PlanEditor, { ...plan, steps: [docs, schema, api, dashboard], previous: plan.steps });
	expect(moved).toContain("Moved · H: Documentation");
	expect(render(PlanEditor, revision)).not.toContain("Moved");
});

test("reviews require meaningful labels and conflicting evidence needs distinct citations", () => {
	expect(validatePlan({ ...plan, steps: [{ ...schema, title: "  " }] })).toBeTruthy();
	for (const finding of [
		{ ...total, claim: "\n" },
		{ ...total, sources: [total.sources[0], total.sources[0]] },
		{ ...total, sources: [total.sources[0], { title: "  " }] },
	])
		expect(validateResearch({ ...report, findings: [finding] })).toBeTruthy();
});
