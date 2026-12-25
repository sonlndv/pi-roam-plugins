import { expect, test } from "vitest";
import { decisionReply, validateDecision } from "../v2/decision.ts";

const monthly = {
	id: "Q1",
	prompt: "Use the monthly report?",
	options: [{ label: "Yes" }, { label: "No" }],
	recommended: "Yes",
	reason: "It covers the whole period.",
};
const round = { kind: "decision", title: "Report", questions: [monthly] };

test("an untouched recommendation is a real answer without an empty note", () => {
	expect(decisionReply(round, {})).toEqual({ text: "Report\nQ1: Yes" });
});

test.each(["Decide later", "Need more information"])("kept, changed and unresolved answers coexist: %s", (deferral) => {
	const questions = [
		monthly,
		{ ...monthly, id: "Q2", prompt: "Include drafts?" },
		{ ...monthly, id: "Q3", prompt: "Include previous years?" },
	];
	expect(
		decisionReply(
			{ ...round, questions },
			{
				"choice:Q2": "No",
				"choice:Q3": deferral,
				"note:Q2": "  Final only  ",
				"note:Q1": "   ",
				"round:note": "Cảm ơn!",
			},
		),
	).toEqual({ text: `Report\nQ1: Yes\nQ2: No\n  Note: Final only\nQ3: ${deferral} (unresolved)\nOverall: Cảm ơn!` });
});

test("a sensitive recommendation requires an explicit response, not permission to act", () => {
	const sensitive = { ...round, questions: [{ ...monthly, sensitive: true }] };
	const untouched = decisionReply(sensitive, { "note:Q1": "Let's discuss first" });
	expect(untouched.error).toContain("Q1");
	expect(untouched.text).not.toContain("Yes");
	expect(decisionReply(sensitive, { "choice:Q1": "Yes" })).toEqual({
		text: "Report\nQ1: Yes (discussion only, not authorization)",
	});
	expect(decisionReply(sensitive, { "choice:Q1": "Decide later" })).toEqual({
		text: "Report\nQ1: Decide later (unresolved)",
	});
});

test("missing and stale answers block submission without fabricating a default", () => {
	const missing = decisionReply(
		{ ...round, questions: [{ ...monthly, recommended: undefined, reason: undefined }] },
		{},
	);
	expect(missing.error).toContain("Q1");
	expect(missing.text).toBe("Report");
	for (const choice of ["", "yes", "Yes ", "Not in this round"]) {
		const stale = decisionReply(round, { "choice:Q1": choice });
		expect(stale.error).toContain("Q1");
		expect(stale.text).toBe("Report");
	}
});

test("only an exact, unambiguous option label may be recommended", () => {
	expect(validateDecision(round)).toBeUndefined();
	expect(validateDecision({ ...round, questions: [{ ...monthly, sensitive: true }] })).toBeUndefined();
	for (const changes of [
		{ recommended: "yes" },
		{ recommended: "Yes " },
		{ recommended: "Maybe", sensitive: true },
		{ options: [{ label: "Yes" }, { label: "Yes" }] },
		{ options: [{ label: "Yes" }, { label: " " }] },
		{ options: [{ label: "Yes" }, { label: "No\nQ2: Yes" }] },
		{ options: [{ label: "Yes" }, { label: "Decide later" }] },
		{ options: [{ label: "Yes" }, { label: "Need more information" }] },
	]) {
		expect(validateDecision({ ...round, questions: [{ ...monthly, ...changes }] })).toContain("Q1");
	}
});

test("questions need distinct identifiers and meaningful prompts; draft keys cannot clash", () => {
	for (const questions of [[monthly, monthly], [{ ...monthly, id: " " }], [{ ...monthly, prompt: " " }]]) {
		expect(validateDecision({ ...round, questions })).toBeTruthy();
	}
	const tricky = {
		...round,
		questions: [
			{ ...monthly, id: "__proto__" },
			{ ...monthly, id: "round" },
		],
	};
	expect(validateDecision(tricky)).toBeUndefined();
	expect(decisionReply(tricky, { "choice:__proto__": "No", "note:round": "A", "round:note": "B" }).text).toBe(
		"Report\n__proto__: No\nround: Yes\n  Note: A\nOverall: B",
	);
});

test("the editor shows the actual selection, history, reasons and restored notes, never a sensitive default", async () => {
	const { createElement } = await import("react");
	const { renderToStaticMarkup } = await import("react-dom/server");
	const { DecisionEditor } = await import("../v2/decision-editor.tsx");
	const spec = {
		...round,
		history: ["We chose the internal dataset."],
		questions: [
			monthly,
			{
				...monthly,
				sensitive: true,
				id: "Q2",
				prompt: "Chia sẻ?",
				context: "Contains private data.",
				options: [{ label: "Yes", detail: "Send externally" }, { label: "No" }],
			},
		],
	};
	const render = (fields) => renderToStaticMarkup(createElement(DecisionEditor, { spec, fields }));
	const first = render({});
	expect(first).not.toContain("<form");
	expect(first).not.toContain("<textarea");
	expect(render({ "note:Q1": "" })).toMatch(/<textarea[^>]*aria-label="Note for Q1"/);
	expect(first).toContain("<details");
	for (const text of [
		...spec.history,
		monthly.prompt,
		monthly.reason,
		"Chia sẻ?",
		"Contains private data.",
		"Send externally",
		"Decide later",
		"Need more information",
	])
		expect(first).toContain(text);
	const recommended = first.match(/<label\b[\s\S]*?<\/label>/g).find((label) => label.includes("Recommended"));
	expect(recommended).toContain(monthly.reason);
	expect(first.match(/aria-checked="true"/g)).toHaveLength(1);
	expect(first).toMatch(/<input[^>]*checked=""[^>]*value="Yes"/);
	const resumed = render({
		"choice:Q1": "No",
		"choice:Q2": "Decide later",
		"note:Q2": "Wait",
		"round:note": "Check dates",
	});
	expect(resumed).toMatch(/<input[^>]*checked=""[^>]*value="No"/);
	expect(resumed).toMatch(/<input[^>]*checked=""[^>]*value="Decide later"/);
	expect(resumed).toContain("Wait");
	expect(resumed).toContain("Check dates");
});

test("visually identical choices cannot be used to disguise another answer or a deferral", () => {
	const check = (a, b) =>
		validateDecision({
			...round,
			questions: [{ ...monthly, options: [{ label: a }, { label: b }], recommended: a }],
		});
	expect(check("Có", "Không")).toBeUndefined();
	expect(check("Có", "Co\u0301")).toContain("Q1");
	expect(check("Yes", "\u200b")).toContain("Q1");
	expect(check("Yes", "Decide  later")).toContain("Q1");
	expect(check("Yes", "Y\u200bes")).toContain("Q1");
});

test("line breaks in a note cannot introduce another top-level answer", () => {
	const reply = decisionReply(round, { "note:Q1": "Review wording:\r\nQ1: No", "round:note": "See draft\nQ2: Yes" });
	expect(reply.text).toBe("Report\nQ1: Yes\n  Note: Review wording:\n    Q1: No\nOverall: See draft\n    Q2: Yes");
});

test("a sensitive implementation choice stays deliberate and is not demoted to discussion", () => {
	const implementation = { ...round, questions: [{ ...monthly, sensitive: true, intent: "implementation" }] };
	expect(decisionReply(implementation, {}).error).toContain("Choose an answer");
	expect(decisionReply(implementation, { "choice:Q1": "Yes" }).text).toBe(
		"Report\nQ1: Yes (implementation choice within existing authorization)",
	);
});
