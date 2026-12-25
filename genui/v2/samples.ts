import type { Spec } from "./types.ts";

const sample = (spec: Spec) => JSON.stringify(spec, null, 2);
export const samples: Record<string, string> = {
	"v2 · Decisions": sample({
		kind: "decision",
		title: "Monthly report",
		context: "Choose how to handle the next report.",
		questions: [
			{
				id: "Q1",
				prompt: "Keep a snapshot of the reviewed data?",
				options: [{ label: "Yes" }, { label: "No" }],
				recommended: "Yes",
				reason: "The totals stay reproducible if a file changes.",
			},
			{
				id: "Q2",
				prompt: "How should we present the numbers?",
				options: [{ label: "Summary and table" }, { label: "Summary only" }],
				recommended: "Summary and table",
				reason: "Readers can check exact amounts.",
			},
		],
	}),
	"v2 · Plan review": sample({
		kind: "plan",
		title: "Reporting changes",
		context: "Try excluding the first step to check its dependencies.",
		steps: [
			{ id: "1", title: "Define the schema" },
			{ id: "2", title: "Implement the API", dependsOn: ["1"] },
			{ id: "3", title: "Build the dashboard", dependsOn: ["2"] },
			{ id: "4", title: "Document the process" },
		],
	}),
	"v2 · Research": sample({
		kind: "research",
		title: "What changed?",
		context: "Fictional figures for a review exercise.",
		findings: [
			{
				id: "F1",
				claim: "The number of lessons is disputed.",
				basis: "conflicting",
				explanation: "The two reports may count cancellations differently.",
				sources: [
					{ title: "Attendance · January", note: "30 lessons" },
					{ title: "Billing · January", note: "28 lessons" },
				],
			},
			{
				id: "F2",
				claim: "The invoice may exclude two cancellations.",
				basis: "inference",
				explanation: "The difference is two lessons, but cancellation records are missing.",
				sources: [],
			},
		],
	}),
	"v2 · Analysis": sample({
		kind: "analysis",
		title: "Teaching costs",
		source: "Illustrative data",
		context: "Try calculating [Lessons] * [Rate] and pivoting by role.",
		columns: ["School", "Role", "Lessons", "Rate"],
		rows: [
			["North", "Lead", 12, 20],
			["North", "Assistant", 4, 12],
			["South", "Lead", 9, 20],
			["South", "Assistant", 5, 12],
		],
	}),
	"Quick choice": sample({
		kind: "decision",
		title: "Monthly report",
		questions: [{
			id: "Q1",
			prompt: "Use the monthly report?",
			lowRisk: true,
			options: [{ label: "Yes" }, { label: "No" }],
			recommended: "Yes",
			reason: "It covers all four weeks.",
		}],
	}),
	"Connected answer": sample({
		kind: "answer",
		title: "Lesson plans",
		context: "At 40 lessons, paying per lesson saves $200. Above 48, the pass is cheaper if it covers every lesson.",
		sections: [
			{ kind: "estimate", id: "lesson", title: "Pay per lesson", unit: "lessons", quantity: 40, rate: 25 },
			{ kind: "comparison", id: "costs", title: "Costs", estimate: "lesson", fixedLabel: "Pass", fixed: 1200 },
		],
		questions: [{ id: "Q1", prompt: "Which plan?", options: [{ label: "Pay per lesson" }, { label: "Pass" }] }],
		rules: [{
			kind: "lowerCost",
			question: "Q1",
			comparison: "costs",
			estimateOption: "Pay per lesson",
			fixedOption: "Pass",
		}],
	}),
};
