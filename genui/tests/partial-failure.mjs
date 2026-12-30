import assert from "node:assert/strict";
import { uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { lessons } from "./connected-reply.mjs";

const chart = {
	id: "sessions",
	title: "Lessons attended",
	supports: ["Q1"],
	table: true,
	points: [{ label: "April", value: 37 }, { label: "May", value: 41 }],
};
const question = { ...lessons.questions[0], recommended: "Pass", reason: "A pass caps the monthly cost." };
const evidence = { ...lessons, title: "Attendance", charts: [chart], questions: [question] };

const chartOnly = {
	...evidence,
	title: "Chart only",
	charts: [{ ...chart, table: false, supports: ["Q1", "Q2"] }],
	questions: [
		question,
		{ ...question, id: "Q2", prompt: "Which plan for another student?" },
		{ id: "Q3", prompt: "Which day?", reason: "Allows preparation during the week.", options: [{ label: "Monday" }, { label: "Friday" }], recommended: "Friday" },
	],
};

export async function partialFailure({ t, pi, client, context, wait, fence, typeNote }) {
	const { server, browser: b } = t;
	const longAnswer = [
		...Array(6).fill('```ui\nCard("Example", [Text("Illustrative")])\n```'),
		fence(chartOnly),
	].join("\n\n");
	const provider = await testModelProvider(server, {
		workspace: pi, by: t.as, name: "Partial failure", script: [fence(evidence), longAnswer, "Reviewed attendance."],
	}, context);
	const { workspace: session } = await server.host.root(
		async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi,
			name: "Partial failure",
			by: { kind: "person", person: t.as.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx), context,
	);
	const addr = { session, conversation: "1" };
	await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "send").submit(
		{ parts: ["Attendance?"], requestId: uuidv7(), whenBusy: "followUp" }, ctx,
	), context);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const scope = 'dialog[aria-label="Attendance"]';
	let panel = `document.querySelector('${scope}')`;
	const button = (name) => `[...${panel}.querySelectorAll('button')].find(el=>el.innerText.trim()==='${name}')`;
	const table = `${panel}.querySelector('table[aria-label="Lessons attended"]')`;
	await wait(panel);
	await wait(`${table} && ${panel}.querySelector('canvas')`);
	await b.evaluate(`${button("Add note")}?.click()`);
	await typeNote("Note for Q1", "Check May", `${scope} `);
	await wait(`!${panel}.innerText.includes('Saving…')`);
	await b.evaluate(`${panel}.querySelector('canvas').dispatchEvent(new Event('contextlost'))`);
	await wait(`${panel}.innerText.includes('Chart unavailable')`);
	assert.deepEqual(await b.evaluate(`[...${table}.tBodies[0].rows].map(r=>[...r.cells].map(c=>c.innerText))`), [
		["April", "37"], ["May", "41"],
	]);
	await b.evaluate(`${button("Review reply")}?.click()`);
	const expected = "Attendance\nQ1: Pass\n  Note: Check May";
	await wait(`(${panel}.querySelector('textarea[aria-label="Reply to Pi"]')?.value ?? ${panel}.querySelector('[aria-label="Reply preview"]')?.innerText) === ${JSON.stringify(expected)}`);
	await wait(`!${button("Send reply")}.disabled`);
	await b.evaluate(`${button("Send reply")}.click()`);
	panel = `document.querySelector('dialog[aria-label="Chart only"]')`;
	await wait(`${panel}?.querySelector('canvas')`);
	const choose = (id, label) => b.evaluate(
		`[...${panel}.querySelectorAll('[aria-label^="${id}:"] label')].find(el=>el.textContent.startsWith('${label}')).click()`,
	);
	await choose("Q2", "Pay per lesson");
	await wait(`!${panel}.innerText.includes('Saving…')`);
	const article = `${panel}.closest('[data-transcript-answer="final"]')`;
	const view = `[...${article}.querySelectorAll('summary')].find(el => el.innerText === 'Interactive view 6')`;
	const frame = `${article}.querySelector('iframe[title="Interactive GenUI card"]')`;
	await b.evaluate(`${view}.click()`);
	await wait(`${frame}?.getBoundingClientRect().height > 0`);
	await b.evaluate(`${view}.click()`);
	await wait(`!${frame}.checkVisibility()`);
	await b.evaluate(`${view}.click()`);
	await wait(`${frame}.checkVisibility()`);
	const toggle = `${panel}.querySelector('section[aria-label="Lessons attended"] summary')`;
	await b.evaluate(`${toggle}.click()`);
	await b.colorScheme("light");
	// Force a known palette change in this isolated page. The bars should
	// follow text color even while folded, rather than disappear on reopen.
	await b.evaluate(`document.documentElement.style.setProperty('--semantic-color-text-primary','rgb(23, 97, 151)')`);
	await b.evaluate(`${toggle}.click()`);
	await wait(`${panel}.querySelector('canvas')?.checkVisibility()`);
	await wait(`[...${panel}.querySelector('canvas').getContext('2d').getImageData(160,100,1,1).data].join(',') === '23,97,151,255'`);
	await b.evaluate(`document.documentElement.style.removeProperty('--semantic-color-text-primary')`);
	await b.evaluate(`${panel}.querySelector('canvas').dispatchEvent(new Event('contextlost'))`);
	await wait(`${panel}.innerText.includes('Chart unavailable')`);
	await b.evaluate(`${button("Review reply")}?.click()`);
	assert.equal(await b.evaluate(`${button("Send reply")}.disabled`), true, "Missing evidence must block an untouched Pass");
	const preview = `(${panel}.querySelector('textarea[aria-label="Reply to Pi"]')?.value ?? ${panel}.querySelector('[aria-label="Reply preview"]')?.innerText)`;
	await wait(`${preview} === 'Chart only\\nQ2: Pay per lesson\\nQ3: Friday'`);
	assert.equal(await b.evaluate(`${panel}.innerText.match(/Evidence unavailable/g)?.length`), 2);
	// Reopen the synced draft with a renderer that fails to initialize.
	const { identifier } = await b.call("Page.addScriptToEvaluateOnNewDocument", {
		source: `const originalContext = HTMLCanvasElement.prototype.getContext;
		HTMLCanvasElement.prototype.getContext = function(...args) {
			if (this.closest('dialog[aria-label="Chart only"]')) throw new Error('private-renderer-detail');
			return originalContext.apply(this, args);
		};`,
	});
	try {
		await b.reload();
		await wait(`${panel}?.innerText.includes('Could not display this chart')`);
		assert.doesNotMatch(await b.evaluate(`${panel}.innerText`), /private-renderer-detail/);
		await b.evaluate(`${button("Review reply")}?.click()`);
		await wait(`${preview} === 'Chart only\\nQ2: Pay per lesson\\nQ3: Friday'`);
		assert.equal(await b.evaluate(`${button("Send reply")}.disabled`), true);
	} finally {
		await b.call("Page.removeScriptToEvaluateOnNewDocument", { identifier });
	}
	await choose("Q1", "Decide later");
	const resolved = "Chart only\nQ1: Decide later (unresolved)\nQ2: Pay per lesson\nQ3: Friday";
	await wait(`${preview} === ${JSON.stringify(resolved)} && !${button("Send reply")}.disabled`);
	await b.evaluate(`${button("Send reply")}.click()`);
	await wait(`document.body.innerText.includes('Reviewed attendance.')`);
	const { items } = await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "read")
		.entries({ limit: 10, order: "descending" }, ctx), context);
	assert.deepEqual(items.filter(e=>e.model?.[0]?.role==="user").map(e=>e.model[0].content.at(-1)?.text), ["Attendance?", expected, resolved]);
	console.log("Verified chart loss with an exact fallback and with dependent choices only.");
}
