import assert from "node:assert/strict";
import { uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { lessons } from "./connected-reply.mjs";

export const rule = {
	kind: "lowerCost",
	question: "Q1",
	comparison: "options",
	estimateOption: "Pay per lesson",
	fixedOption: "Pass",
};
const advice = {
	...lessons,
	title: "Compare tuition",
	charts: [{ id: "budget", title: "Budget", supports: ["Q1"], table: false, points: [{ label: "May", value: 1400 }] }],
	rules: [rule, { ...rule, question: "Q3" }],
	questions: [
		...lessons.questions,
		{ id: "Q2", prompt: "When?", reason: "Leaves the week for practice.", recommended: "Monday", options: [{ label: "Monday" }, { label: "Tuesday" }] },
		{ ...lessons.questions[0], id: "Q3", prompt: "Which plan for the second student?" },
	],
};

export async function changingAdvice(fixture) {
	for (const loseChart of [false, true]) await checkAdvice(fixture, loseChart);
}

async function checkAdvice({ t, pi, context, wait, fence }, loseChart) {
	const { browser: b, server } = t;
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by: t.as,
			name: loseChart ? "Tuition without chart" : "Tuition",
			script: [fence(advice), "Tuition reply received."],
		},
		context,
	);
	const { workspace: session } = await server.host.root(
		async (ctx) =>
			makeWorkspace(
				await ctx.get(Things, {}),
				SessionWorkspace,
				{
					workspace: pi,
					name: loseChart ? "Tuition without chart" : "Tuition",
					by: { kind: "person", person: t.as.person },
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				},
				ctx,
			),
		context,
	);
	const client = await server.client(t.as, context);
	const conversation = (ctx) => ctx.get(AgentConversation, { session, conversation: "1" });
	await client.root(
		async (ctx) =>
			withTicks(await conversation(ctx), "send").submit(
				{ parts: ["Compare the lesson plans."], requestId: uuidv7(), whenBusy: "followUp" },
				ctx,
			),
		context,
	);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const panel = `document.querySelector('dialog[aria-label="Compare tuition"]')`;
	const button = (label) => `[...${panel}.querySelectorAll('button')].find(el=>el.innerText.trim()==='${label}')`;
	const choose = (id, label) =>
		b.evaluate(
			`[...${panel}.querySelectorAll('[aria-label^="${id}:"] label')].find(el=>el.textContent.startsWith('${label}')).click()`,
		);
	const quantity = async (value) => {
		await b.evaluate(`(() => {
			const input=${panel}.querySelector('input[aria-label="Quantity (lessons)"]');
			input.focus(); input.select(); document.execCommand('insertText',false,'${value}');
		})()`);
		await wait(`${panel}.querySelector('input').value === '${value}' && !${panel}.hasAttribute('data-draft-unsynced')`);
	};
	const review = async (expected) => {
		await b.evaluate(`${button("Review reply")}?.click()`);
		await wait(
			`(${panel}.querySelector('textarea[aria-label="Reply to Pi"]')?.value ?? ${panel}.querySelector('[aria-label="Reply preview"]')?.innerText) === ${JSON.stringify(expected)}`,
		);
	};
	await wait(panel);
	await wait(`${panel}.innerText.includes('$1,000 < $1,200')`);
	const summary = `${panel}.querySelector('[aria-label="Round summary"]').innerText`;
	assert.ok(await b.evaluate(`${summary}.includes('3 selected')`));
	await choose("Q3", "Pay per lesson");
	await wait(`${panel}.innerText.includes('Your choice: Pay per lesson') && !${panel}.innerText.includes('Saving…')`);
	await b.reload();
	await wait(panel);
	if (loseChart) {
		await b.evaluate(`${panel}.querySelector('canvas').dispatchEvent(new Event('contextlost'))`);
		await wait(`${panel}.innerText.includes('Evidence unavailable')`);
	}
	await quantity(60);
	await wait(`${panel}.innerText.includes('Advice changed: Pass costs less: $1,200 < $1,500')`);
	assert.ok(await b.evaluate(`${summary}.includes('2 selected') && ${summary}.includes('1 unanswered')`));
	await review("Compare tuition\nQ2: Monday\nQ3: Pay per lesson");
	assert.equal(await b.evaluate(`${button("Send reply")}.disabled`), true);
	await wait(`${panel}.innerText.includes('Your choice stays Pay per lesson')`);
	await quantity(40);
	await b.reload();
	await wait(panel);
	assert.ok(await b.evaluate(`${summary}.includes('2 selected') && ${summary}.includes('1 unanswered')`));
	await review("Compare tuition\nQ2: Monday\nQ3: Pay per lesson");
	assert.equal(await b.evaluate(`${button("Send reply")}.disabled`), true);
	await quantity("invalid");
	await wait(
		`${panel}.innerText.includes("Unknown") && ${panel}.innerText.includes("lessons × $25") && ${panel}.innerText.includes("below $1,200")`,
	);
	await choose("Q1", "Pass");
	await wait(`!${button("Send reply")}.disabled`);
	await choose("Q1", "Decide later");
	const expected = "Compare tuition\nQ1: Decide later (unresolved)\nQ2: Monday\nQ3: Pay per lesson";
	await review(expected);
	await wait(`!${button("Send reply")}.disabled`);
	await b.evaluate(`${button("Send reply")}.click()`);
	await wait(`document.body.innerText.includes('Tuition reply received.')`);
	const { items } = await client.root(
		async (ctx) => withTicks(await conversation(ctx), "read").entries({ limit: 10, order: "descending" }, ctx),
		context,
	);
	assert.deepEqual(
		items.filter((e) => e.model?.[0]?.role === "user").map((e) => e.model[0].content.at(-1)?.text),
		["Compare the lesson plans.", expected],
	);
	console.log(`Verified changed advice, sticky unresolved default and explicit deferral (${loseChart ? "lost" : "working"} chart).`);
}
