import { expect, test } from "vitest";
import { BACKGROUND_CONTEXT as ctx } from "@earendil-works/pi-roam/v1";
import { inputAuthor, inputDraft } from "@earendil-works/pi-roam/v1/harness";
import {
	Harness,
	MemoryStorage,
	createRegistry,
	createModels,
	fauxProvider,
	fauxAssistantMessage,
	fauxToolCall,
	InboxDoc,
	LiveDoc,
	UserEntry,
} from "@earendil-works/pi-roam/v1/worker";
import { parseSpec } from "../v2/spec.ts";
import { authored, extension } from "./authored.mjs";
import { evidence, missed } from "./bounded-repair.mjs";
import { lessons } from "./connected-reply.mjs";
import { rule } from "./changing-advice.mjs";

const question = {
	id: "Q1",
	prompt: "Use the monthly report?",
	options: [{ label: "Yes" }, { label: "No" }],
	recommended: "Yes",
	reason: "It covers the whole period.",
};
const decision = { kind: "decision", title: "Báo cáo", questions: [question] };
const step = { id: "S1", title: "Schema" };
const plan = { kind: "plan", title: "Migration", steps: [step] };
const finding = { id: "F1", claim: "Costs differ", basis: "unknown", explanation: "No data yet", sources: [] };
const research = { kind: "research", title: "Costs", findings: [finding] };
const analysis = {
	kind: "analysis",
	title: "Usage",
	columns: ["Name", "Value"],
	rows: [
		["", 0],
		[false, null],
	],
};

test("only closed, bounded JSON specs cross from an answer to a native editor", () => {
	for (const spec of [decision, plan, research, analysis]) {
		expect(parseSpec(JSON.stringify(spec))).toEqual(spec);
		for (const extra of [{ title: "  " }, { title: 4 }, { context: null }, { action: "send" }]) {
			expect(() => parseSpec(JSON.stringify({ ...spec, ...extra }))).toThrow();
		}
	}
	for (const source of [
		"null",
		"[]",
		"{",
		"{}",
		JSON.stringify({ ...decision, kind: "__proto__" }),
		" ".repeat(1024 * 1024) + JSON.stringify(decision),
		JSON.stringify(decision) + "\n```",
		"alert(1)",
	]) {
		expect(() => parseSpec(source)).toThrow();
	}
});

test("nested input stays typed and every editor's semantic rules apply before rendering", () => {
	for (const [spec, changes, error] of [
		[decision, { questions: [] }, /questions/],
		[decision, { questions: [{ ...question, sensitive: "false" }] }, /sensitive/],
		[decision, { questions: [{ ...question, options: [{ label: "Yes" }] }] }, /options/],
		[
			decision,
			{ questions: [{ ...question, options: [{ label: "Yes", send: true }, { label: "No" }] }] },
			/send|options/,
		],
		[decision, { questions: [{ ...question, recommended: "yes" }] }, /recommendation/],
		[plan, { steps: [{ ...step, dependsOn: ["S1"] }] }, /Circular/],
		[plan, { previous: [{ ...step, dependsOn: ["S2"] }] }, /Unknown prerequisite/],
		[research, { findings: [{ ...finding, basis: "conflicting" }] }, /both conflicting/],
		[research, { findings: [{ ...finding, sources: [{ title: "A", url: "javascript:bad" }] }] }, /HTTPS/],
		[analysis, { rows: [[null]] }, /column count/],
		[analysis, { rows: [[1, {}]] }, /rows/],
		[analysis, { rows: [] }, /rows/],
	])
		expect(() => parseSpec(JSON.stringify({ ...spec, ...changes }))).toThrow(error);
	expect(() => parseSpec(JSON.stringify(analysis).replace(",0]", ",1e999]"))).toThrow();
});

test("the four standalone authoring tools produce one verbatim, renderable block, not a submission", async () => {
	const guide = extension();
	const prompt = await guide.sections[0].render({});
	for (const phrase of ["plain text", "grill-me", "grill-with-docs", "VERBATIM", "ui"])
		expect(prompt).toContain(phrase);
	for (const spec of [decision, plan, research, { ...analysis, context: "```\n# Not another fence" }]) {
		const { kind, ...args } = spec;
		const tool = guide.tools.find((t) => t.name === `son__genui__${kind}`);
		expect(tool.parameters.properties).toHaveProperty(Object.keys(args)[1]);
		expect(tool.parameters.additionalProperties).toBe(false);
		const result = await tool.execute(tool.prepareArguments(args));
		expect(result.structuredOutput).toBe(result.output[0].text);
		expect(result.structuredOutput).toContain("VERBATIM");
		const block = result.structuredOutput.match(/```genui\n([^\n]+)\n```$/);
		expect(parseSpec(block[1])).toEqual(spec);
	}
});

test("authoring rejects coercion, ambiguous recommendations and outputs too large to copy", async () => {
	const { tools } = extension();
	const ask = tools.find((t) => t.name.endsWith("__decision"));
	const args = (changes) => ({ title: "Report", questions: [{ ...question, ...changes }] });
	expect(() => ask.prepareArguments(args({ sensitive: "false" }))).toThrow(/sensitive/);
	await expect(ask.execute(args({ recommended: "maybe" }))).rejects.toThrow(/recommendation/);
	const explore = tools.find((t) => t.name.endsWith("__analysis"));
	await expect(
		explore.execute({ title: "Data", columns: ["A"], rows: Array(50).fill(["x".repeat(1000)]) }),
	).rejects.toThrow(/smaller/);
});

function run(input, options = {}) {
	const author = options.author ?? { kind: "person", person: "p1", name: "Son" };
	const { content, entry } = inputDraft(author, input, []);
	const items = [{ ...entry, id: 1, model: [{ role: "user", content }] }];
	const api = {
		conversationId: 1,
		taskId: 20,
		async snapshot(doc) {
			if (doc === LiveDoc) return { run: { taskId: 20, first: 1, inputs: [1] } };
			if (doc === InboxDoc) return { items: options.pending ? [{ mode: "steer" }] : [] };
		},
		async entries(query) {
			return { items: query.order === "ascending" ? items : items.toReversed() };
		},
	};
	return { api, items, ctx: { abortSignal: options.aborted ? AbortSignal.abort() : undefined } };
}
const answer = (text) => ({ role: "assistant", stopReason: "stop", content: [{ type: "text", text }] });
const fenced = (spec) => "```genui\n" + JSON.stringify(spec) + "\n```";
function recovery() {
	const guide = extension();
	return Object.assign({}, ...guide.hooks.map((hook) => hook.handlers));
}

test("ordinary, grilling and invalid choices get a single formatting-only continuation", async () => {
	const { onYield } = recovery();
	for (const [input, output] of [
		["Help me decide", "Use the monthly report?"],
		["Pick", "A or B?"],
		["grill-me", "Which approach do you prefer? A or B?"],
		["grill-with-docs", "Should we proceed with option A?"],
		["Giúp tôi chọn", "Bạn muốn chọn phương án nào?"],
		["Ask", fenced({ ...decision, questions: [{ ...question, recommended: "Maybe" }] })],
		["Plan", "```genui\n{bad JSON}\n```"],
	]) {
		const { api, items, ctx } = run(input);
		const retry = await onYield(answer(output), api, ctx);
		expect(retry?.kind, output).toBe("continue");
		expect(retry.continue).toMatch(/genui/i);
		expect(retry.continue).toMatch(/no tools/i);
		items.push({ kind: UserEntry.kind, model: [{ role: "user", content: retry.continue }] });
		expect(await onYield(answer(output), api, ctx)).toBeUndefined();
	}
});

test("leave comparisons, ordinary code, plain text, valid cards, new and aborted inputs alone", async () => {
	const { onYield } = recovery();
	const ask = "Do you want me to proceed?";
	for (const [input, output, options] of [
		["Compare", "A or B: both plans cost $120. B costs less above ten seats."],
		["Compare", "Which plan is cheaper? B at twelve seats."],
		["Ask", `${ask}\n${fenced(decision)}`],
		["Ask", `I used the \`\`\`genui fence.\n${fenced(decision)}`],
		["Ask", `${fenced(decision)}\n\n\`\`\`genui\n{}\n\`\`\``],
		["Ask", `${ask}\n\`\`\`ui\nCard(\"Report\", [])\n\`\`\``],
		["Code", `\`\`\`text\n${ask}\n\`\`\``],
		["grill-me but plain text please", ask],
		["No cards please", fenced({})],
		["Chỉ dùng văn bản", ask],
		["Ask", ask, { pending: true }],
		["Ask", ask, { aborted: true }],
		["Ask", ask, { author: { kind: "plugin", plugin: "son.genui", name: "Plugin" } }],
	]) {
		const { api, ctx } = run(input, options);
		expect(await onYield(answer(output), api, ctx), input + ": " + output).toBeUndefined();
	}
});

test("a finished explanation, comparison or background exchange needs no automatic controls", async () => {
	const { onYield } = recovery();
	const prompt = await extension().sections[0].render({});
	for (const cue of ["agent-to-agent", "mermaid", "calculator", "lowRisk:true", "sensitive:true"])
		expect(prompt).toContain(cue);
	for (const [input, output] of [
		["What is the rate?", "The published rate is $12 per seat."],
		["Compare the fees.", "Basic costs less. Pro includes support.\n\n|Plan|Fee|\n|---|---|\n|Basic|$12|\n|Pro|$29|"],
		["How do invoices become totals?", "Only approved amounts count.\n\n```mermaid\nflowchart LR\n Invoice --> Review -->|Approved| Total\n```"],
		["What changes as seat count rises?", "Each extra seat adds $12. Illustrative only.\n\n```ui\n" + prompt.split("Example:\n").at(-1) + "\n```"],
		["Ask me in plain text", "Monthly or annual?"],
	]) {
		const { api, ctx } = run(input);
		expect(await onYield(answer(output), api, ctx), input).toBeUndefined();
	}
	for (const author of [
		{ kind: "conversation", name: "main", conversation: "1", main: true },
		{ kind: "subagent", name: "reviewer", conversation: "2", outcome: "answered" },
		{ kind: "agent", name: "reports", session: "00000000-0000-7000-8000-000000000001" },
	]) {
		const { api, ctx, items } = run("Ask a question", { author });
		expect(inputAuthor(items[0])?.kind).toBe(author.kind);
		expect(await onYield(answer("Monthly or annual?"), api, ctx), author.kind).toBeUndefined();
	}
});

test("a corrective request has no tools and a stray call is blocked even after a worker restart", async () => {
	const { api, items, ctx } = run("Ask me");
	const hooks = recovery();
	const { continue: content } = await hooks.onYield(answer("Shall I continue?"), api, ctx);
	const system = { role: "system", content: "instructions", toolsAdded: [{ name: "write" }] };
	const user = { role: "user", content };
	items.push({ kind: UserEntry.kind, model: [user] });
	const retry = await hooks.beforeRequest({ messages: [system, user] }, api, ctx);
	expect(retry.messages[0].toolsAdded ?? []).toEqual([]);
	expect(system.toolsAdded).toHaveLength(1);
	for (const active of [hooks, recovery()]) {
		const call = { name: "write", arguments: {} };
		expect((await active.beforeTool(call, api, ctx))?.block).toBeTruthy();
		expect((await active.afterTool(call, { isError: true }, api, ctx))?.control?.terminate).toBe(true);
	}
	const next = run("Do something else");
	expect(await hooks.beforeRequest({ messages: [system, ...next.items[0].model] }, next.api, ctx)).toBeUndefined();
	expect(await hooks.beforeTool({ name: "write" }, next.api, ctx)).toBeUndefined();
});

test("Pi Durable preserves the original answer and stops an attempted external call on the only retry", async () => {
	const registry = createRegistry();
	registry.install(extension());
	let calls = 0;
	registry.install({
		name: "test",
		tools: [
			{
				name: "counter",
				description: "Count",
				parameters: { type: "object", properties: {} },
				async execute() {
					calls++;
					return { output: [] };
				},
			},
		],
	});
	const faux = fauxProvider();
	const model = faux.getModel();
	const models = createModels();
	models.setProvider(faux.provider);
	faux.setResponses([
		fauxAssistantMessage("Use the monthly report?"),
		fauxAssistantMessage(fauxToolCall("counter", {})),
		fauxAssistantMessage("Unexpected third turn"),
	]);
	const harness = await Harness.open(new MemoryStorage(), { registry, models }, ctx);
	try {
		const chat = await harness.root(ctx, { agent: { model: { provider: model.provider, modelId: model.id } } });
		const submission = await chat.submit(
			inputDraft({ kind: "person", person: "p1", name: "Son" }, "Ask me", []),
			ctx,
		);
		await submission.wait(ctx);
		expect(faux.state.callCount).toBe(2);
		expect(calls).toBe(0);
		const history = await chat.entries({}, 12, undefined, ctx);
		expect(history.items.some((item) => item.model?.[0]?.content?.[0]?.text === "Use the monthly report?")).toBe(
			true,
		);
	} finally {
		await harness.close(ctx);
	}
});

test("recovery leaves a short visible status instead of exposing its schema and internal prompt in chat", async () => {
	const hooks = recovery();
	const { api, ctx } = run("Ask me");
	const retry = await hooks.onYield(answer("Should I use the monthly report?"), api, ctx);
	expect(retry.continue.length).toBeLessThan(100);
	const formatted = await hooks.beforeRequest({ messages: [{ role: "user", content: retry.continue }] }, api, ctx);
	expect(formatted.messages.at(-1).content).toContain('"kind":"decision"');
});

test("query snapshots require a source and capture time; a reference never contains a command to execute", async () => {
	const tool = extension().tools.find((t) => t.name.endsWith("__analysis"));
	const { kind, ...args } = { ...analysis, sourceKind: "query" };
	await expect(tool.execute(args)).rejects.toThrow(/source and asOf/);
	const input = { ...args, source: "Monthly totals", asOf: "2026-01-01" };
	const result = await tool.execute(tool.prepareArguments(input));
	expect(parseSpec(result.structuredOutput.split("```genui\n")[1].split("\n")[0])).toEqual({ kind, ...input });
	expect(() => tool.prepareArguments({ ...input, sql: "select 1" })).toThrow();
});

test("the advertised connected answer authors a guided choice with linked advice and unknown inputs", async () => {
	const [estimate, comparison] = lessons.sections;
	const guided = { ...lessons, sections: [{ ...estimate, quantity: null }, comparison], rules: [rule] };
	expect(await authored(guided)).toBe(fenced(guided));
	await expect(authored({ ...guided, rules: [{ ...rule, comparison: "missing" }] })).rejects.toThrow(/comparison/);
	await expect(authored({ ...guided, layout: "desktop" })).rejects.toThrow();
});

test("only the missing choice after a diagram and table gets a formatting turn", async () => {
	const { api, ctx } = run("Compare billing schedules and ask me");
	const hooks = recovery();
	const retry = await hooks.onYield(answer(missed), api, ctx);
	expect(retry?.kind).toBe("continue");
	const messages = [answer(missed), { role: "user", content: retry.continue }];
	const request = await hooks.beforeRequest({ messages }, api, ctx);
	expect(request.messages.at(-1).content).toMatch(/only one missing or repaired fenced genui/);
	expect(request.messages.at(-1).content).toMatch(/no tools/i);
});

test("a mixed answer needs an explicit final choice and no existing reply owner", async () => {
	const { onYield } = recovery();
	const { api, ctx } = run("Compare billing schedules and ask me");
	const legacy = (body) => `\n\n\`\`\`ui\n${body}\n\`\`\``;
	const ask = "Monthly or annual?";
	for (const output of [
		`- ${ask}`, `1. ${ask}`, `> ${ask}`, `\`${ask}\``, `Example:\n${ask}`, `“${ask}”`,
		`Example:\n\n${ask}`, `\`\`\`text\n${ask}\n\`\`\``, `    ${ask}`,
		`${ask}\nMonthly is cheaper.`, `Monthly or monthly?`, `Which plan?`,
		`${evidence}\n\nWhich plan?`, `${evidence}\n\nDo you prefer one?`, `${evidence}\n\nChoose a plan?`,
		`${evidence}\n\n${fenced(decision)}\n\n${ask}`,
		`${evidence}\n\n${fenced(lessons)}\n\n${ask}`,
		`${evidence}\n\n${fenced(analysis)}\n\n${ask}`,
		`${evidence}${legacy('Send("Monthly")')}\n\n${ask}`,
		`${evidence}\n\n> ${ask}`, `${evidence}\n\n- ${ask}`, `${evidence}\n\n\`\`\`txt\n${ask}`,
	]) expect(await onYield(answer(output), api, ctx), output).toBeUndefined();
	for (const output of [
		`${evidence}\n\n**${ask}**`, `${evidence}\n\nDo you want to keep this plan?`,
		`${evidence}${legacy('Card("Totals", [Metric("Annual", "$100")])')}\n\n${ask}`,
	]) expect((await onYield(answer(output), api, ctx))?.kind, output).toBe("continue");
});

test("a mixed correction stops on cancellation, superseding input or a malformed second answer", async () => {
	for (const options of [{ pending: true }, { aborted: true }, { author: { kind: "conversation", name: "main", conversation: "1", main: true } }]) {
		const { api, ctx } = run("Compare", options);
		expect(await recovery().onYield(answer(missed), api, ctx)).toBeUndefined();
	}
	const plain = run("Compare in plain text");
	expect(await recovery().onYield(answer(missed), plain.api, plain.ctx)).toBeUndefined();
	const { api, ctx, items } = run("Compare");
	expect(await recovery().onYield(answer(missed), { ...api, taskId: 99 }, ctx)).toBeUndefined();
	const { continue: content } = await recovery().onYield(answer(missed), api, ctx);
	items.push({ model: [answer(missed)] }, { kind: UserEntry.kind, model: [{ role: "user", content }] });
	const restarted = recovery();
	expect((await restarted.beforeTool({ name: "write" }, api, ctx))?.block).toBeTruthy();
	expect(await restarted.onYield(answer("```genui\n{bad JSON}\n```"), api, ctx)).toBeUndefined();
	expect(await restarted.onYield(answer(missed), api, ctx)).toBeUndefined();
});

test("new decision and answer recommendations require reasons without invalidating stored cards", async () => {
	const { reason, ...historic } = question;
	for (const spec of [decision, lessons]) {
		const stored = { ...spec, questions: [historic] };
		expect(parseSpec(JSON.stringify(stored))).toEqual(stored);
		await expect(authored(stored)).rejects.toThrow(/reason/);
		await expect(authored({ ...spec, questions: [{ ...historic, reason: "   " }] })).rejects.toThrow();
	}
});

test("Pi uses the submitted choice within existing authority without asking for a repeat", async () => {
	const prompt = await extension().sections[0].render({});
	expect(prompt).toContain("within an already authorized task");
	expect(prompt).toContain("do not ask them to repeat it");
	expect(prompt).toContain("A selection, review or reply is not permission or proof of action.");
});
