import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, PHONE, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { authored } from "./authored.mjs";
import { lessons } from "./connected-reply.mjs";
import { rule } from "./changing-advice.mjs";

const matrix = {
	kind: "matrix",
	id: "terms",
	title: "Illustrative plan terms",
	columns: ["Pay per lesson", "Pass", "Family"],
	rows: [
		{ criterion: "Price", values: ["$25 each", "$1,200", "$1,800"], decisive: true },
		{ criterion: "Students", values: ["1", "1", "4"], decisive: true },
		{ criterion: "Refunds", values: ["Yes", "No", "No"] },
		{ criterion: "Booking", values: ["1 day", "5 days", "5 days"] },
		{ criterion: "Equipment", values: ["Rental", "Included", "Included"] },
		{ criterion: "Guest visits", values: ["0", "1", "2"] },
		{ criterion: "Locations", values: ["East", "East", "Both"] },
		{ criterion: "Weekend availability", values: ["Yes", "No", null] },
	],
	caveat: "Pass expires in June. Unused lessons are lost.",
};
const plans = {
	...lessons,
	title: "Tuition review",
	sections: [matrix, ...lessons.sections],
	rules: [rule],
	questions: [{ ...lessons.questions[0], prompt: "Which individual plan?" }],
};

export async function responsiveEvidence({ t, pi, client, wait, typeNote, scoped }) {
	const { server, browser: b, as: by } = t;
	const provider = await testModelProvider(server, {
		workspace: pi, by, name: "Plans", script: [await authored(plans), "Tuition received."],
	}, context);
	const { workspace: session } = await server.host.root(
		async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi, name: "Plans", by: { kind: "person", person: by.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx), context,
	);
	const addr = { session, conversation: "1" };
	await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "send").submit(
		{ parts: ["Compare tuition."], requestId: uuidv7(), whenBusy: "followUp" }, ctx,
	), context);
	await b.size({ ...PHONE, width: 320 });
	await b.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const scope = `dialog[aria-label="${plans.title}"]`;
	const panel = `document.querySelector('${scope}')`;
	const terms = `${panel}?.querySelector('section[aria-label="Illustrative plan terms"]')`;
	const toggle = `${terms}.querySelector('summary')`;
	const table = `${terms}.querySelector('table[aria-label="Illustrative plan terms"]')`;
	await wait(terms);
	const inline = await b.evaluate(`${terms}.innerText`);
	for (const text of ["Price", "Pay per lesson: $25 each", "Pass: $1,200", "Family: $1,800", "Students", matrix.caveat, "Full comparison"]) {
		assert.ok(inline.includes(text), `Missing inline: ${text}`);
	}
	assert.ok(!inline.includes("Weekend availability"));
	const click = (name) => scoped(plans.title, name);
	await b.evaluate(`${panel}.querySelector('[role=radiogroup] label').click()`);
	await wait(`${panel}.innerText.includes('Your choice: Pay per lesson')`);
	await click("Add note");
	await typeNote("Note for Q1", "Kiểm tra giá", `${scope} `);
	await wait(`!${panel}.innerText.includes('Saving…')`);
	assert.ok(await b.evaluate(`matchMedia('(prefers-reduced-motion: reduce)').matches`));
	const quantity = `${panel}.querySelector('input[aria-label="Quantity (lessons)"]')`;
	await b.evaluate(`${quantity}.focus(); ${quantity}.scrollIntoView({block:'center'})`);
	const position = await b.evaluate(`${quantity}.getBoundingClientRect().top`);
	await b.evaluate(`${quantity}.select(); document.execCommand('insertText',false,'60')`);
	await wait(`${panel}.innerText.includes('Advice changed: Pass costs less') && !${panel}.innerText.includes('Saving…')`);
	assert.ok(await b.evaluate(`document.activeElement === ${quantity}`));
	assert.equal(await b.evaluate(`${quantity}.getBoundingClientRect().top`), position);
	await b.evaluate(`${toggle}.focus()`);
	await b.enter();
	await wait(`${table}?.checkVisibility()`);
	assert.deepEqual(await b.evaluate(`[...${table}.querySelectorAll('th[scope=col]')].map(h=>h.innerText)`),
		["Criterion", "Pay per lesson", "Pass", "Family"]);
	assert.equal(await b.evaluate(`${table}.querySelectorAll('th[scope=row]').length`), 8);
	assert.deepEqual(await b.evaluate(`[...${table}.rows[8].cells].map(c=>c.innerText)`),
		["Weekend availability", "Yes", "No", "Unknown"]);
	const region = `${terms}.querySelector('[role=region][aria-label="Full comparison: Illustrative plan terms"]')`;
	const fit = async () => {
		assert.ok(await b.evaluate(`${toggle}.getBoundingClientRect().height >= 44`), "Touch target");
		assert.ok(await b.evaluate(`(() => {
			for (let el=${region}.parentElement; el; el=el.parentElement) {
				if (el.scrollWidth > el.clientWidth + 1) return false;
			}
			return true;
		})()`), "No horizontal overflow outside matrix");
		assert.deepEqual(await b.evaluate(`[...${table}.querySelectorAll("th, td")]
			.filter(cell => cell.scrollWidth > cell.clientWidth).map(cell => cell.innerText)`), [], "No overlapping labels");
	};
	await fit();
	const key = async (key, windowsVirtualKeyCode, modifiers = 0) => {
		for (const type of ["keyDown", "keyUp"]) {
			await b.call("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode, modifiers });
		}
	};
	await key("Tab", 9);
	assert.ok(await b.evaluate(`document.activeElement === ${region}`));
	await key("ArrowRight", 39);
	await wait(`${region}.scrollLeft > 0`);
	const expand = `[...${panel}.querySelectorAll('button')].find(el => el.innerText.trim() === 'Expand')`;
	await b.evaluate(`${expand}.focus()`);
	await b.enter();
	await wait(`${panel}.matches(':modal') && ${table}.checkVisibility()`);
	await fit();
	await b.size({ ...PHONE, width: 420 });
	// Obsidian palette and font contract, as in the sandbox appearance fixture.
	const previousStyle = await b.evaluate(`document.documentElement.style.cssText`);
	await b.evaluate(`(() => {
		const s = document.documentElement.style;
		s.colorScheme = 'light dark';
		s.setProperty('--semantic-color-text-primary', 'light-dark(#192431, #f0f4f7)');
		s.setProperty('--semantic-color-background-surface', 'light-dark(#f5f7fa, #0c121a)');
		s.setProperty('--semantic-font-family-ui', '"Roam Geist", sans-serif');
		s.setProperty('--semantic-font-family-code', '"Roam Geist Mono", monospace');
		s.setProperty('--semantic-typography-ui-primary', '24px/1.4 var(--semantic-font-family-ui)');
	})()`);
	await b.size({ ...PHONE, width: 320 });
	await wait(`innerWidth === 320 && getComputedStyle(${table}.rows[1].cells[1]).fontSize === '24px'`);
	await fit();
	for (const [scheme, foreground, background] of [
		["light", "rgb(25, 36, 49)", "rgb(245, 247, 250)"],
		["dark", "rgb(240, 244, 247)", "rgb(12, 18, 26)"],
	]) {
		await b.call("Emulation.setEmulatedMedia", { features: [
			{ name: "prefers-reduced-motion", value: "reduce" }, { name: "prefers-color-scheme", value: scheme },
		] });
		await wait(`getComputedStyle(${table}.rows[1].cells[0]).color === '${foreground}' &&
			getComputedStyle(${table}.rows[1].cells[0]).backgroundColor === '${background}'`);
		assert.ok(await b.evaluate(`getComputedStyle(${table}).fontFamily.includes('Roam Geist')`));
	}
	await b.escape();
	await wait(`!${panel}.matches(':modal') && ${table}.checkVisibility()`);
	await fit();
	assert.ok(await b.evaluate(`document.activeElement === ${expand}`), "Return focus to Expand");
	assert.ok(await b.evaluate(`${region}.scrollLeft > 0`), "Keep matrix position");
	await key("Tab", 9);
	await key("Tab", 9);
	assert.ok(await b.evaluate(`document.activeElement === ${region}`));
	await key("Tab", 9, 8);
	assert.ok(await b.evaluate(`document.activeElement === ${toggle}`));
	await b.enter();
	await wait(`!${table}.checkVisibility() && document.activeElement === ${toggle}`);
	assert.equal(await b.evaluate(`${panel}.querySelector('textarea[aria-label="Note for Q1"]').value`), "Kiểm tra giá");
	assert.match(await b.evaluate(`${panel}.innerText`), /Advice changed: Pass costs less.*Your choice stays Pay per lesson/);
	const expected = "Tuition review\nQ1: Pay per lesson\n  Note: Kiểm tra giá";
	await click("Review reply");
	await wait(`${panel}.querySelector('textarea[aria-label="Reply to Pi"]')?.value === ${JSON.stringify(expected)}`);
	await click("Send reply");
	await wait(`document.body.innerText.includes('Tuition received.')`);
	const { items } = await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "read")
		.entries({ limit: 10, order: "ascending" }, ctx), context);
	assert.deepEqual(items.filter(e => e.model?.[0]?.role === "user").map(e => e.model[0].content.at(-1).text),
		["Compare tuition.", expected]);
	await b.evaluate(`document.documentElement.style.cssText = ${JSON.stringify(previousStyle)}`);
	await b.call("Emulation.setEmulatedMedia", { features: [] });
	console.log("Verified responsive evidence and exact reply at 320 px.");
}
