import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, targetPath, testModelProvider, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { answer, study } from "./review-contributions.mjs";

export async function startCard({ t, pi, client, wait, scoped }, ...specs) {
	const { server, browser: b, as: by } = t;
	const title = specs.length === 1 ? specs[0].title : "Combined reply";
	const provider = await testModelProvider(server, {
		workspace: pi, by, name: title,
		script: [specs.map(spec => "```genui\n" + JSON.stringify(spec) + "\n```").join("\n\n"), "Reply received.", "Revision received."],
	}, context);
	const { workspace: session } = await server.host.root(
		async ctx => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi, name: title, by: { kind: "person", person: by.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx), context,
	);
	const addr = { session, conversation: "1" };
	await client.root(async ctx => withTicks(await ctx.get(AgentConversation, addr), "send").submit(
		{ parts: ["Show the card."], requestId: uuidv7(), whenBusy: "followUp" }, ctx,
	), context);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const panel = `document.querySelector('dialog[aria-label="${title}"]')`;
	const button = name => `[...${panel}.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(name)})`;
	const synced = `!${panel}.hasAttribute('data-draft-unsynced')`;
	const click = label => scoped(title, label);
	const replies = async () => {
		const { items } = await client.root(async ctx => withTicks(await ctx.get(AgentConversation, addr), "read")
			.entries({ limit: 20, order: "ascending" }, ctx), context);
		return items.filter(e => e.model?.[0]?.role === "user").slice(1).map(e => e.model[0].content.at(-1).text);
	};
	async function fill(field, text) {
		await b.evaluate(`(${field}).select()`);
		await b.call("Input.insertText", { text });
		await wait(`(${field}).value===${JSON.stringify(text)}`);
	}
	return { b, panel, click, button, synced, replies, fill, addr };
}

export async function inspection(args) {
	const { wait } = args;
	const steps = [{ id: "A", title: "Current", detail: "Original description" }, { id: "B", title: "Retained" }];
	const findings = [{ ...study.findings[0], sources: [{ title: "Public source", url: "https://example.org/source" }] }];
	const matrix = {
		kind: "matrix", title: "Versions", id: "matrix", columns: ["Simple", "Extended", "Full"],
		rows: [{ criterion: "Languages", values: ["English", "Tiếng Việt", "Both"], decisive: true }],
	};
	const [lesson, cost, rates, plan] = answer.sections;
	const sections = [
		lesson,
		{ ...lesson, id: "tuition", title: "Tuition", unit: "months", quantity: 10, rate: 60 },
		{ ...cost, id: "annual", title: "Annual cost", estimate: "tuition", fixedLabel: "Group course", fixed: 900 },
		cost, rates, plan, { ...study, findings }, matrix,
	];
	const { b, panel, fill, button, click, synced, replies } = await startCard(args,
		{ kind: "plan", title: "Plan", steps, previous: [{ id: "A", title: "Earlier" }, steps[1]] },
		{ kind: "research", title: "Evidence", findings },
		{ ...answer, sections },
	);
	await wait(panel);
	const description = `[...${panel}.querySelectorAll('label')].find(e=>e.innerText.startsWith('Description for A'))?.querySelector('textarea')`;
	await fill(description, "Excluded draft");
	await click("Include A");
	await fill(`${panel}.querySelector('input[aria-label="Quantity (months)"]')`, "87");
	await wait(`${panel}.innerText.includes('Tuition: $5,220')`);
	await click("Pass");
	await click("Comment on S2");
	await fill(`${panel}.querySelector('[aria-label="Note on S2"]')`, "Unsent proposal");
	await click("Review reply");
	const exact = "Only this text.\nKhông gửi bản nháp.";
	await fill(`${panel}.querySelector('[aria-label="Reply to Pi"]')`, exact);
	await wait(`${synced} && !${button("Send reply")}.disabled`);
	await click("Send reply");
	await wait(`${panel}?.innerText.includes('Submitted to Pi')`);
	await b.size({ ...PHONE, width: 320 });
	await wait(`innerWidth===320 && ${panel}?.innerText.includes('Review details')`);
	await click("Review details");
	assert.equal(await b.evaluate(`${panel}.querySelector('pre').textContent`), exact);
	assert.deepEqual(await b.evaluate(`[...${panel}.querySelectorAll('input, textarea, select')].map(el=>el.value)`), []);
	assert.doesNotMatch(await b.evaluate(`${panel}.textContent`), /Excluded draft|Unsent proposal|Comment on|Send reply|87 months|5,220/);
	assert.match(await b.evaluate(`${panel}.innerText`), /Estimates are illustrative/);
	for (const [title, estimate, fixed] of [
		["Annual cost", "Tuition: $600", "Group course: $900 (fixed)"],
		["Costs", "Pay per lesson: $1,000", "Pass: $1,200 (fixed)"],
	]) {
		const comparison = `${panel}.querySelector('section[aria-label="${title}"]')`;
		assert.deepEqual(await b.evaluate(`${comparison}.innerText.split('\\n')`), [title, estimate, fixed]);
	}
	for (const [name, count] of [["Previous proposal", 1], ["Unchanged steps", 1], ["Sources", 2], ["Full comparison", 1]]) {
		const targets = `[...${panel}.querySelectorAll('summary')].filter(el=>el.innerText.startsWith('${name}'))`;
		assert.equal(await b.evaluate(`${targets}.length`), count, name);
		for (let i = 0; i < count; i++) {
			await b.evaluate(`${targets}[${i}].focus()`);
			await b.enter();
			await wait(`${targets}[${i}].parentElement.open`);
		}
	}
	assert.equal(await b.evaluate(`${panel}.querySelectorAll('a[href="https://example.org/source"]').length`), 2);
	const table = `${panel}.querySelector('[aria-label="Full comparison: Versions"]')`;
	await b.evaluate(`${table}.focus()`);
	for (const type of ["keyDown", "keyUp"]) {
		await b.call("Input.dispatchKeyEvent", { type, key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
	}
	await wait(`${table}.scrollLeft>0 && document.activeElement===${table}`);
	await click("Collapse");
	await click("Revise");
	await wait(`${description}?.value==='Excluded draft' && ${synced}`);
	assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Note on S2"]').value`), "Unsent proposal");
	assert.deepEqual(await replies(), [exact]);
	console.log("Verified keyboard inspection of the original evidence, exact receipt, private revision and one delivery.");
}

export async function sensitiveConflicts(args) {
	const { wait } = args;
	for (const inline of [true, false]) {
		const title = inline ? "Sharing" : "Sharing preferences";
		const questions = [{ id: "Q1", sensitive: true, prompt: "Who can read the report?", options: [{ label: "Team" }, { label: "Author" }] }];
		if (!inline) questions.push({ id: "Q2", prompt: "Which format?", options: [{ label: "Table" }, { label: "List" }], recommended: "Table" });
		const { b, click, panel, button, synced, replies } = await startCard(args, { kind: "decision", title, questions });
		const field = `${panel}.querySelector('textarea[aria-label="Reply to Pi"]')`;
		const preview = `${panel}.querySelector('${inline ? "[role=group] pre" : "pre[aria-label=\"Reply preview\"]"}')`;
		const review = inline ? "Edit reply" : "Review reply";
		const toggle = `${panel}.querySelector('[data-review-toggle]')`;
		const edited = "Văn bản đã sửa.\nKeep this wording.";
		const updated = answer => `${title}\nQ1: ${answer} (discussion only, not authorization)${inline ? "" : "\nQ2: Table"}`;
		const checkConflict = async (answer, send) => {
			await wait(`${panel}?.innerText.includes('Regenerate reply') && ${synced}`);
			assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Edited reply"]')?.textContent`), edited);
			assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Updated answers"]')?.textContent`), updated(answer));
			assert.ok(await b.evaluate(`${button(send)}.disabled && ${toggle}.disabled && !${field} && !${preview}`));
			await click(review);
			assert.ok(await b.evaluate(`!${field} && !${preview}`));
		};
		await wait(panel);
		await click("Team");
		await wait(`${synced} && ${preview}`);
		await click(review);
		await wait(`${field} && document.activeElement===${field}`);
		await b.evaluate(`${field}.setSelectionRange(0,${field}.value.length)`);
		await b.call("Input.insertText", { text: edited });
		await wait(`${field}.value===${JSON.stringify(edited)} && ${synced}`);
		await click(inline ? "Show preview" : "Close review");
		await wait(`${preview}?.textContent===${JSON.stringify(edited)}`);
		assert.ok(await b.evaluate(`document.activeElement===${toggle}`), "Closing the review returns focus");
		await click("Author");
		await checkConflict("Author", "Send reply");
		await b.reload();
		await checkConflict("Author", "Send reply");
		await click("Keep my text");
		await wait(`${synced} && ${preview}?.textContent===${JSON.stringify(edited)}`);
		assert.deepEqual(await replies(), []);
		await click("Send reply");
		await wait(`${panel}.innerText.includes('Revise')`);
		await click(inline ? "Revise reply" : "Revise");
		await wait(`${synced} && ${preview}?.checkVisibility()`);
		await click(review);
		await wait(`${field} && document.activeElement===${field}`);
		await click("Team");
		await checkConflict("Team", "Send revised reply");
		await b.reload();
		await checkConflict("Team", "Send revised reply");
		await click("Regenerate reply");
		const revised = `Revision 1 · ${title}\n${updated("Team")}`;
		await wait(`${synced} && ${preview}?.textContent===${JSON.stringify(revised)}`);
		assert.deepEqual(await replies(), [edited]);
		await click("Send revised reply");
		await wait(`${panel}?.innerText.includes('Revise') && document.body.innerText.includes('Revision received.')`);
		assert.deepEqual(await replies(), [edited, revised]);
		console.log(`Verified ${inline ? "inline" : "Round"} sensitive conflict, reload, keep, revise, regenerate and exact delivery.`);
	}
}
