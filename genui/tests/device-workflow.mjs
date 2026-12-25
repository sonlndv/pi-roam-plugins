import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { Browser, person, ids, PHONE, DESKTOP, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { authored } from "./authored.mjs";
import { review } from "./compact-round.mjs";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { PrivateState } from "../v2/storage.ts";

export const report = {
	...review, kind: "answer", title: "Quarterly report",
	sections: [{
		kind: "matrix", id: "formats", title: "Formats", columns: ["Digest", "Detailed"],
		rows: [
			{ criterion: "Charts", values: ["No", "Yes"], decisive: true },
			{ criterion: "Drafts", values: ["No", "Optional"] },
		],
	}],
};
const phone = { ...PHONE, width: 320 };
const card = `document.querySelector('dialog[aria-label="Quarterly report"]')`;
const bar = `${card}.querySelector('[aria-label="Round summary"]')`;
const note = `${card}.querySelector('textarea[aria-label="Note for Q1"]')`;

async function start({ t, pi, client }, viewport) {
	const by = t.as;
	const provider = await testModelProvider(t.server, {
		workspace: pi, by, name: `Report ${viewport.width}`, script: [await authored(report), "Report received."],
	}, context);
	const { workspace: session } = await t.server.host.root(
		async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi, name: `Report ${viewport.width}`, by: { kind: "person", person: by.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx), context,
	);
	const addr = { session, conversation: "1" };
	await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "send").submit(
		{ parts: ["Review the report."], requestId: uuidv7(), whenBusy: "followUp" }, ctx,
	), context);
	return { addr, path: targetPath([pi, session], { kind: "workspace", workspace: session }) };
}

async function appearance(b, dark) {
	await b.colorScheme(dark ? "dark" : "light");
	await b.evaluate(`(() => {
		const s = document.documentElement.style;
		s.colorScheme = 'light dark';
		s.setProperty('--semantic-color-text-primary', 'light-dark(#192431, #f0f4f7)');
		s.setProperty('--semantic-color-background-surface', 'light-dark(#f5f7fa, #0c121a)');
		s.setProperty('--semantic-font-family-ui', '"Niphra ${dark ? "Serif" : "Sans"}", sans-serif');
		s.setProperty('--semantic-typography-ui-primary', '28px/1.4 var(--semantic-font-family-ui)');
		s.setProperty('--semantic-typography-ui-secondary', '24px/1.4 var(--semantic-font-family-ui)');
		return document.fonts.ready.then(() => true);
	})()`);
}

const preview = `${card}.querySelector('textarea[aria-label="Reply to Pi"]')`;
const composer = "[data-composer] [contenteditable=true]";
const button = (name) => `[...${card}.querySelectorAll('button')].find(el => el.innerText.trim() === '${name}')`;
const synced = `!${card}.hasAttribute('data-draft-unsynced')`;
const visible = (target) => `(() => {
	const el = ${target}, r = el.getBoundingClientRect();
	return el.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
		[0.25,0.5,0.75].every(f => [0.2,0.8].every(g =>
			el.contains(document.elementFromPoint(r.left+r.width*f, r.top+r.height*g))));
})()`;

async function compactSummary(b, ...labels) {
	const { height, viewport } = await b.evaluate(`({ height: ${bar}.offsetHeight, viewport: innerHeight })`);
	assert.ok(height <= viewport / 5, `Round summary takes ${height}px of ${viewport}px at enlarged text`);
	assert.equal(await b.evaluate(`getComputedStyle(${bar}).fontSize`), "24px");
	for (const label of [...labels, "Submit"]) {
		assert.equal(await b.evaluate(`getComputedStyle(${button(label)}).fontSize`), "28px");
		assert.ok(await b.evaluate(visible(button(label))), `${label} clear of the dock`);
	}
}

async function fit(b) {
	assert.ok(await b.evaluate(`document.documentElement.scrollWidth <= innerWidth && ${card}.scrollWidth <= ${card}.clientWidth`));
	// The table scrolls locally. Compact buttons' hit slop can extend beyond
	// their box; test for clipped text rather than counting that as overflow.
	assert.deepEqual(await b.evaluate(`[...${card}.querySelectorAll('button,label,summary,div,span,strong,th,td,textarea')]
		.filter(el => el.checkVisibility() && el.clientWidth && !el.matches('[role=region]') &&
			(el.scrollWidth > el.clientWidth+1 || ((el.matches('label') || getComputedStyle(el).overflowY==='hidden')
				&& el.scrollHeight > el.clientHeight+1))).map(el => el.innerText.slice(0,30))`), []);
}

async function activate(b, wait, target, touch) {
	await b.evaluate(`(${target}).scrollIntoView({block:'center'})`);
	if (!touch) await b.evaluate(`(${target}).focus()`);
	await wait(visible(target), b);
	if (touch) {
		const point = await b.evaluate(`(() => {
			const r=(${target}).getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2};
		})()`);
		await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
		await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	} else if (await b.evaluate(`document.activeElement.matches('[role=radio]')`)) {
		for (const type of ["keyDown", "keyUp"]) {
			await b.call("Input.dispatchKeyEvent", { type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
		}
	} else await b.enter();
}

async function edit({ t, wait }, from, path) {
	const b = t.browser;
	await b.size(from);
	await b.colorScheme("light");
	await t.open(path);
	await wait(card);
	const use = (target) => activate(b, wait, target, from.phone);
	await use(`${card}.querySelector('button[aria-label="Add note for Q1"]')`);
	await wait(`document.activeElement===${note}`);
	await b.call("Input.insertText", { text: "Kiểm tra quý" });
	await wait(`${note}.value === 'Kiểm tra quý' && ${synced}`);
	assert.match(await b.evaluate(`getComputedStyle(${note}).fontFamily`), /Niphra Sans/);
	await appearance(b, true);
	await wait(`getComputedStyle(${card}).color === 'rgb(240, 244, 247)' && getComputedStyle(${note}).fontSize === '28px'`);
	assert.match(await b.evaluate(`getComputedStyle(${note}).fontFamily`), /Niphra Serif/);
	// Settings change the typography and reflow the page; scroll the still-
	// focused note back into view before checking it against the dock.
	await b.evaluate(`${note}.scrollIntoView({block:'center'})`);
	await wait(`${visible(note)} && ${note}.getBoundingClientRect().bottom <= ${bar}.getBoundingClientRect().top`);
	assert.ok(await b.evaluate(`document.activeElement === ${note} && ${note}.value === 'Kiểm tra quý'`));
	await b.evaluate(`${bar}.scrollIntoView({block:'center'})`);
	await wait(visible(button("Review reply")), b);
	assert.equal(await b.evaluate(`getComputedStyle(${bar}).position`), "static");
	if (from.phone) await compactSummary(b, "2 unanswered", "Review reply");
	await b.screenshot(`dist/device-${from.width}.png`);
	await fit(b);
	for (const [id, choice] of [["Q4", "Yes"], ["Q5", "No"]]) {
		const group = `${card}.querySelector('[role=radiogroup][aria-label^="${id}:"]')`;
		const radio = `[...${group}.querySelectorAll('label')].find(el=>el.innerText.trim()==='${choice}').querySelector('[role=radio]')`;
		await use(radio);
		await wait(`${radio}.getAttribute('aria-checked') === 'true' && ${synced}`);
	}
	await wait(`${bar}.innerText.includes('5 answered')`);
	const toggle = `${card}.querySelector('summary')`;
	const table = `${card}.querySelector('table[aria-label="Formats"]')`;
	await use(toggle);
	await wait(`${table}.checkVisibility() && ${table}.innerText.includes('Optional')`);
	await fit(b);
	await use(toggle);
	await wait(`!${table}.checkVisibility() && ${note}.value === 'Kiểm tra quý' && ${synced}`);
}

// A fresh browser profile signs into the same isolated host as openPage.
// Do not copy local storage, the draft, or the first profile's credentials.
async function resume({ t, wait }, to, path, expected, direct) {
	const { person, name } = t.as;
	const issued = await t.server.host.root(async (ctx) => (await ctx.get(SignIns, {})).issue({
		person, name, provider: "test", subject: person, label: "Second device", kind: "browser",
	}, ctx), context);
	const b = await Browser.start();
	try {
		assert.notEqual(b.context, t.browser.context);
		await b.size(to);
		await b.open(`${t.origin}/_pi-roam/signed-in`);
		await b.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(issued.token)})`);
		await b.open(t.origin + path);
		await wait(`${card} && ${note}?.value === 'Kiểm tra quý' && ${bar}.innerText.includes('5 answered')`, b);
		await b.type(composer, "Independent draft");
		await appearance(b, false);
		const inline = `${card}.querySelector('pre[aria-label="Reply preview"]')`;
		await wait(`!${preview} && ${inline}?.checkVisibility() && !${button("Submit")}.disabled`, b);
		assert.equal(await b.evaluate(`${inline}.textContent`), expected);
		if (!direct) {
			await activate(b, wait, button("Review reply"), to.phone);
			await wait(`${preview} && document.activeElement === ${preview} && ${visible(preview)}`, b);
			assert.equal(await b.evaluate(`${preview}.value`), expected);
			if (to.phone) {
				await b.evaluate(`${bar}.scrollIntoView({block:'center'})`);
				await wait(visible(button("Close review")), b);
				await compactSummary(b, "Close review");
			}
		}
		await fit(b);
		await wait(`!${button("Submit")}.disabled`, b);
		await activate(b, wait, button("Submit"), to.phone);
		await wait(`document.body.innerText.includes('Report received.') && ${card}?.innerText.includes('Submitted to Pi')`, b);
		assert.equal(await b.text(composer), "Independent draft");
		assert.deepEqual(b.errors, []);
	} finally {
		await b.close();
	}
}

export async function deviceWorkflow(args) {
	const { t, client, wait } = args;
	const guest = await t.server.client(await person(t.server, { name: "Another reviewer" }, context), context);
	const expected = "Quarterly report\nQ1: Yes\n  Note: Kiểm tra quý\nQ2: Yes\nQ3: No\nQ4: Yes\nQ5: No (discussion only, not authorization)";
	for (const [from, to, direct] of [[phone, DESKTOP, false], [DESKTOP, phone, false], [DESKTOP, phone, true]]) {
		const { addr, path } = await start(args, from);
		const messages = async () => (await client.root(async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "read")
			.entries({ limit: 10, order: "ascending" }, ctx), context)).items.map(e => e.model?.[0]);
		const replies = async () => (await messages()).filter(m => m?.role === "user").map(m => m.content.at(-1).text);
		await edit(args, from, path);
		const answer = (await messages()).find(m => m?.role === "assistant");
		const key = JSON.stringify(["answer", addr.session, addr.conversation, `a:${answer.timestamp}`]);
		const read = (as) => as.root(async (ctx) => {
			const ref = await ctx.get(PrivateState, { key });
			(await ref.current.watch(ctx)).start(async () => {});
			return ref.current.value.value;
		}, context);
		assert.match(await read(client), /Kiểm tra quý/);
		assert.equal(await read(guest), null);
		assert.deepEqual(await replies(), ["Review the report."]);
		await resume(args, to, path, expected, direct);
		await wait(`${card}?.innerText.includes('Submitted to Pi')`);
		assert.deepEqual(await replies(), ["Review the report.", expected]);
		console.log(`Verified ${from.width} → ${to.width} emulated Round, private sync, composer and single delivery (${direct ? "direct Submit" : "with editor"}).`);
	}
}
