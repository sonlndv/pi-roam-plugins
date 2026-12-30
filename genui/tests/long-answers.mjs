import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, PHONE, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { lessons } from "./connected-reply.mjs";

const code = (lang, text) => "```" + lang + "\n" + text + "\n```";
const repeated = 'Card("Example", [Text("Alternative")])';
const answer = (title) => code("genui", JSON.stringify({ ...lessons, title, context: "Pass expires in June." }));
const mixed = [
	"Check the alternatives.",
	code("js", repeated),
	code("ui", repeated),
	code("mermaid", "flowchart LR\n Lessons --> Cost"),
	...Array(6).fill(code("ui", repeated)),
	"Compare the totals.",
	answer("Long comparison"),
].join("\n\n");

export async function longAnswers({ t, pi, client, wait, scoped }) {
	const { server, browser: b } = t;
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by: t.as,
			name: "Long answers",
			script: [mixed, answer("Short comparison"), "Both replies received."],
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
					name: "Long answers",
					by: { kind: "person", person: t.as.person },
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				},
				ctx,
			),
		context,
	);
	const addr = { session, conversation: "1" };
	await client.root(
		async (ctx) =>
			withTicks(await ctx.get(AgentConversation, addr), "send").submit(
				{ parts: ["Compare the plans."], requestId: uuidv7(), whenBusy: "followUp" },
				ctx,
			),
		context,
	);
	await b.size(PHONE);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const panel = `document.querySelector('dialog[aria-label="Long comparison"]')`;
	const article = `${panel}?.closest('[data-transcript-answer="final"]')`;
	await wait(panel);
	const visible = await b.evaluate(`${article}.innerText`);
	assert.match(
		visible,
		/Check the alternatives\..*Example.*Interactive view 1.*Lessons.*Cost.*Interactive view 7.*Compare the totals\..*Pass expires in June\..*\$1,000.*Which plan\?/s,
	);
	assert.equal(visible.split(repeated).length - 1, 1, "Only the ordinary code example stays visible");
	assert.equal(await b.evaluate(`${article}.querySelectorAll('iframe').length`), 0);
	await scoped("Long comparison", "Pass");
	const toggle = `[...${article}.querySelectorAll('summary')].find(el => el.innerText === 'Interactive view 7')`;
	const frame = `${article}.querySelector('iframe[title="Interactive GenUI card"]')`;
	// Release the transcript's bottom pin before changing the answer's height.
	// Otherwise a resize can move the summary between touchend and click.
	await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", x: 180, y: 350, deltaX: 0, deltaY: -400 });
	await b.evaluate(`${toggle}.focus()`);
	await b.enter();
	await wait(`${frame}?.getBoundingClientRect().height > 0`);
	assert.equal(await b.evaluate(`${article}.querySelectorAll('iframe').length`), 1);
	await b.enter();
	await wait(`!${toggle}.closest('details').open && !${frame}?.checkVisibility()`);
	const point = await b.evaluate(`(async () => {
		const el = ${toggle};
		el.scrollIntoView({block:'center'});
		let previous;
		for (let i = 0; i < 60; i++) {
			await new Promise(requestAnimationFrame);
			const r = el.getBoundingClientRect();
			const x = r.left + r.width/2, y = r.top + r.height/2;
			if (el.contains(document.elementFromPoint(x, y))) {
				if (previous?.x === x && previous.y === y) return {x,y};
				previous = {x,y};
			} else {
				previous = undefined;
				el.scrollIntoView({block:'center'});
			}
		}
		throw new Error('Disclosure not touchable');
	})()`);
	await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
	await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await wait(`${frame}?.checkVisibility() && ${frame}.getBoundingClientRect().height > 0`);
	assert.equal(await b.evaluate(`${article}.querySelectorAll('iframe').length`), 1);
	assert.equal(
		await b.evaluate(`[...${article}.querySelectorAll('button')].filter(e=>e.innerText.trim()==='Send reply').length`),
		1,
	);
	// Capture the browser clipboard boundary without touching the machine's clipboard.
	const copied = await b.evaluate(`(async () => {
		let text;
		Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async value => { text = value; } } });
		try {
			${article}.querySelector('[aria-label="Copy answer"]').click();
			await Promise.resolve();
			return text;
		} finally { delete navigator.clipboard; }
	})()`);
	assert.equal(copied, mixed);
	await b.evaluate(`${article}.querySelector('[aria-label="Quote"]').click()`);
	await wait(`document.querySelector('[data-chip-kind="quote"]')?.innerText.includes('Check the alternatives.')`);

	const submit = async (title) => {
		const dialog = `document.querySelector('dialog[aria-label="${title}"]')`;
		await b.evaluate(`${dialog}.scrollIntoView({block:'end'})`);
		await wait(`[...${dialog}.querySelectorAll('button')].some(e=>e.innerText.trim()==='Send reply' && !e.disabled)`);
		await scoped(title, "Send reply");
		await wait(`${dialog}?.innerText.includes('Submitted to Pi')`);
	};
	await submit("Long comparison");
	const short = `document.querySelector('dialog[aria-label="Short comparison"]')`;
	await wait(short);
	assert.equal(await b.evaluate(`${short}.querySelectorAll('[role=radio][aria-checked=true]').length`), 0);
	await scoped("Short comparison", "Pay per lesson");
	await submit("Short comparison");
	await wait(`document.body.innerText.includes('Both replies received.')`);
	const { items } = await client.root(
		async (ctx) =>
			withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 20, order: "descending" }, ctx),
		context,
	);
	assert.deepEqual(
		items.filter((e) => e.model?.[0]?.role === "user").map((e) => e.model[0].content.at(-1)?.text),
		["Compare the plans.", "Long comparison\nQ1: Pass", "Short comparison\nQ1: Pay per lesson"],
	);
	console.log("Verified late decision, keyboard/touch disclosure and independent adjacent submissions.");
}
