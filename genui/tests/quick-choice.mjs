import { earlierAnswer, earlierReplies } from "./delivery-integrity.mjs";
import { authored } from "./authored.mjs";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, PHONE, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const question = {
	id: "Q1",
	prompt: "Use the monthly report?",
	lowRisk: true,
	recommended: "Yes",
	reason: "It covers all four weeks.",
	options: [{ label: "Yes" }, { label: "No" }],
};
const report = { kind: "decision", title: "Monthly report", questions: [question] };

export async function quickChoice({ t, pi, client, wait, fence, typeNote, scoped }) {
	const { server, browser: b, as: by } = t;
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by,
			name: "Quick choices",
			script: [
				await authored(report),
				"Report choice received.\n\n" + fence({ ...report, title: "Touch choice" }),
				fence({
					...report,
					title: "Report detail",
					questions: [
						{
							...question,
							options: [{ label: "Yes" }, { label: "OnlyIncludeTheLastSevenDays" }],
						},
					],
				}),
				[
					fence({ ...report, title: "Mixed choice" }),
					fence({
						kind: "plan",
						title: "Mixed plan",
						steps: [{ id: "One", title: "Review timing" }],
					}),
				].join("\n\n"),
				earlierAnswer(fence),
				"Retry received.",
			],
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
					name: "Quick reply",
					by: { kind: "person", person: by.person },
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				},
				ctx,
			),
		context,
	);
	const addr = { session, conversation: "1" };
	const replies = async () => {
		const { items } = await client.root(
			async (ctx) =>
				withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 20, order: "ascending" }, ctx),
			context,
		);
		return items.filter((e) => e.model?.[0]?.role === "user").map((e) => e.model[0].content.at(-1).text);
	};
	await client.root(
		async (ctx) =>
			withTicks(await ctx.get(AgentConversation, addr), "send").submit(
				{ parts: ["Ask about reports."], requestId: uuidv7(), whenBusy: "followUp" },
				ctx,
			),
		context,
	);
	await b.size({ ...PHONE, width: 382 }); // Isolated host has 12px transcript gutters.
	await b.colorScheme("light");
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const quick = `document.querySelector('[role="group"][aria-label="Use the monthly report?"]')`;
	await wait(`${quick}?.innerText.includes('Send No')`);
	await b.evaluate(`document.fonts.ready.then(() => ${quick}.scrollIntoView({block:'center'}))`);
	const box = await b.evaluate(`${quick}.getBoundingClientRect().toJSON()`);
	assert.equal(box.width, 358);
	assert.ok(box.height > 0 && box.height <= 180);
	// No hidden model-authored title or ID in the one-tap reply.
	const visible = await b.evaluate(`${quick}.innerText`);
	for (const text of [question.prompt, question.reason, report.title, question.id, "Send Yes", "Send No", "Add note"]) {
		assert.ok(visible.includes(text), `Missing from quick choice: ${text}`);
	}
	const { data } = await b.call("Page.captureScreenshot", { clip: { ...box, scale: 1 } });
	await writeFile("dist/quick-358.png", Buffer.from(data, "base64"));
	console.log(`Quick choice: ${box.width} × ${box.height} CSS px (dist/quick-358.png)`);
	await b.evaluate(`[...${quick}.querySelectorAll('button')].find(el => el.innerText.trim() === 'Send No').focus()`);
	assert.deepEqual(await replies(), ["Ask about reports."]);
	await b.enter();
	await wait(`document.body.innerText.includes('Report choice received.')`);
	const afterKey = ["Ask about reports.", "Monthly report\nQ1: No"];
	assert.deepEqual(await replies(), afterKey);

	await wait(`${quick}?.innerText.includes('Touch choice')`);
	await b.evaluate(`${quick}.scrollIntoView({block:'center'})`);
	const point = await b.evaluate(`(() => {
		const button = [...${quick}.querySelectorAll('button')].find(el => el.innerText.trim() === 'Send Yes');
		const r = button.getBoundingClientRect();
		return {x:r.left+r.width/2,y:r.top+r.height/2};
	})()`);
	await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
	await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	const beforeNote = [...afterKey, "Touch choice\nQ1: Yes"];
	await wait(`${quick}?.innerText.includes('Report detail')`);
	assert.deepEqual(await replies(), beforeNote);

	await b.size({ ...PHONE, width: 320 });
	await wait(`${quick}?.innerText.includes('Send OnlyIncludeTheLastSevenDays')`);
	// Force enlarged text at every typography level, including the native buttons.
	assert.ok(
		await b.evaluate(`(() => {
		const group = ${quick};
		for (const el of [group, ...group.querySelectorAll('span, button')]) {
			el.style.fontSize = '28px';
			el.style.lineHeight = '1.4';
		}
		return [group, ...group.querySelectorAll('button')].every(el =>
			el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight);
	})()`),
		"Larger text and long labels must reflow without clipping",
	);
	await b.evaluate(`[...${quick}.querySelectorAll('button')].find(el => el.innerText.trim() === 'Add note').click()`);
	const detail = `document.querySelector('dialog[aria-label="Report detail"]')`;
	await wait(`${detail}?.querySelector('textarea[aria-label="Note for Q1"]')`);
	await b.evaluate(`${detail}.scrollIntoView({block:'center'})`);
	await typeNote("Note for Q1", "Check the dates.", 'dialog[aria-label="Report detail"] ');
	await scoped("Report detail", "OnlyIncludeTheLastSevenDays");
	await wait(`!${detail}.hasAttribute('data-draft-unsynced')`);
	assert.deepEqual(await replies(), beforeNote);
	await scoped("Report detail", "Preview reply");
	const visiblePreview = `${detail}.querySelector('[role="group"] pre')`;
	assert.equal(await b.evaluate(`${visiblePreview}.textContent`), "Report detail\nQ1: OnlyIncludeTheLastSevenDays\n  Note: Check the dates.");
	assert.ok(await b.evaluate(`(() => {
		const radios = [...${detail}.querySelectorAll('input[type="radio"]')];
		return radios.length === 4 && radios.every(el => Math.abs(el.getBoundingClientRect().x - radios[0].getBoundingClientRect().x) < 1);
	})()`), "Answer and deferral radios share a gutter at 320px");
	await wait(`[...${detail}.querySelectorAll('button')].some(el=>el.innerText.trim()==='Send reply' && !el.disabled)`);
	await b.evaluate(`${detail}.querySelector('[role="group"] pre').scrollIntoView({block:'center'})`);
	const { data: previewShot } = await b.call("Page.captureScreenshot");
	await writeFile("dist/inline-preview-320.png", Buffer.from(previewShot, "base64"));
	await scoped("Report detail", "Send reply");
	const mixed = `document.querySelector('dialog[aria-label="Combined reply"]')`;
	await wait(`${mixed}?.querySelector('section[aria-label="Mixed choice"]')`);
	const article = `${mixed}.closest('[data-transcript-answer="final"]')`;
	assert.equal(await b.evaluate(`[...${article}.querySelectorAll('button')].filter(e=>e.innerText==='Send reply').length`), 1);
	assert.equal(await b.evaluate(`!!${quick}`), false);
	assert.deepEqual(await replies(), [
		...beforeNote,
		"Report detail\nQ1: OnlyIncludeTheLastSevenDays\n  Note: Check the dates.",
	]);
	const beforeMixed = await replies();
	await scoped("Combined reply", "Review reply");
	const preview = `${mixed}.querySelector('textarea[aria-label="Reply to Pi"]')`;
	assert.equal(await b.evaluate(`${preview}.value`), "Mixed choice\nQ1: Yes", "untouched plan stays private");
	await scoped("Combined reply", "No");
	await scoped("Combined reply", "Include One");
	const expected = "Mixed choice\nQ1: No\n\nPlan review: Mixed plan (proposal only)\nExclude One: Review timing";
	await wait(`${preview}.value === ${JSON.stringify(expected)} && !${mixed}.hasAttribute('data-draft-unsynced')`);
	await b.reload();
	await wait(`${mixed}?.querySelector('section[aria-label="Mixed plan"]')`);
	await scoped("Combined reply", "Review reply");
	assert.equal(await b.evaluate(`${preview}.value`), expected);
	await scoped("Combined reply", "Send reply");
	await wait(`document.body.innerText.includes('Received both sections.')`);
	assert.deepEqual(await replies(), [...beforeMixed, expected]);
	console.log("Verified one reopened plan + decision submission.");
	await earlierReplies({ b, client, addr, wait, replies, scoped });
	console.log("Verified keyboard and touch quick send, draft with note, and mixed-answer review.");
}
