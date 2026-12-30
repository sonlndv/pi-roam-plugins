import assert from "node:assert/strict";

const options = [{ label: "Yes" }, { label: "No" }];
export const review = {
	kind: "decision",
	title: "Report preferences",
	context: "All figures cover the last quarter.",
	questions: [
		{ id: "Q1", prompt: "Show trends?", reason: "Highlights changes over time.", context: "The April sample is small.", options, recommended: "Yes" },
		{ id: "Q2", prompt: "Show totals?", reason: "Shows the overall scale.", options, recommended: "Yes" },
		{ id: "Q3", prompt: "Show drafts?", reason: "Only final figures are comparable.", options, recommended: "No" },
		{ id: "Q4", prompt: "Include charts?", options },
		{ id: "Q5", prompt: "Discuss sharing?", reason: "Align on privacy first.", options, recommended: "Yes", sensitive: true },
	],
};

export const followup = {
	kind: "decision",
	title: "Trend details",
	questions: [{ id: "Q6", prompt: "Compare trends by week?", options }],
};

export async function compactRound({ b, wait, scoped, typeNote, entries }) {
	const scope = `dialog[aria-label="${review.title}"] `;
	const panel = `document.querySelector('${scope.trim()}')`;
	const click = (label) => scoped(review.title, label);
	await wait(panel);
	await b.evaluate(`${panel}.scrollIntoView({block:'start'})`);
	assert.equal((await b.evaluate(`${panel}.innerText`)).split(review.context).length, 2);
	assert.ok(
		await b.evaluate(`${panel}.innerText.indexOf('The April sample') > ${panel}.innerText.indexOf('Show trends?')`),
	);
	assert.equal(await b.evaluate(`${panel}.querySelectorAll('textarea').length`), 0);
	await click("Add note");
	await typeNote("Note for Q1", "Kiểm tra quý", scope);
	await click("Add overall note");
	await typeNote("Overall note", "Compare last year", scope);
	await wait(
		`${panel}.querySelector('textarea[aria-label="Overall note"]').value === 'Compare last year' && !${panel}.hasAttribute('data-draft-unsynced')`,
	);
	await b.reload();
	await wait(panel);
	for (const [name, value] of [
		["Note for Q1", "Kiểm tra quý"],
		["Overall note", "Compare last year"],
	]) {
		assert.equal(await b.evaluate(`${panel}.querySelector('textarea[aria-label="${name}"]')?.value`), value);
	}
	// Replacing saved wording must not dismiss the editor between keystrokes.
	await b.evaluate(`(() => {
		const note=${panel}.querySelector('textarea[aria-label="Note for Q1"]');
		note.focus(); note.select(); document.execCommand('delete');
	})()`);
	assert.ok(await b.evaluate(`document.activeElement.matches('textarea[aria-label="Note for Q1"]')`));
	await b.call("Input.insertText", { text: "Kiểm tra quý I" });
	await wait(
		`${panel}.querySelector('textarea[aria-label="Note for Q1"]').value === 'Kiểm tra quý I' && !${panel}.hasAttribute('data-draft-unsynced')`,
	);
	const group = (id) => `${panel}.querySelector('[role="radiogroup"][aria-label^="${id}:"]')`;
	const choose = (id, label) =>
		b.evaluate(
			`[...${group(id)}.querySelectorAll('label')].find(el=>el.innerText.trim()===${JSON.stringify(label)}).click()`,
		);
	// A touch on the visible label must select it even when the dialog gains
	// focus between touchend and click. A synthetic label.click() skips this.
	const defer = `[...${group("Q4")}.querySelectorAll('label')].find(el=>el.innerText.trim()==='Decide later')`;
	await b.evaluate(`${defer}.scrollIntoView({block:'center',behavior:'instant'})`);
	const point = await b.evaluate(`(() => {
		const el=${defer}, r=el.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
		return el.contains(document.elementFromPoint(x,y)) ? {x,y} : null;
	})()`);
	assert.ok(point);
	await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
	await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await wait(`${defer}.querySelector('input').checked`);
	await wait(`!${panel}.hasAttribute('data-draft-unsynced')`);
	const bar = `${panel}.querySelector('[aria-label="Round summary"]')`;
	const submit = `[...${panel}.querySelectorAll('button')].find(el=>el.innerText.trim()==='Send reply')`;
	assert.equal(await b.evaluate(`${group("Q5")}.querySelectorAll('[aria-checked="true"]').length`), 0);
	assert.ok(await b.evaluate(`${submit}.disabled`));
	assert.match(await b.evaluate(`${panel}.innerText`), /Choose an answer or defer Q5/);
	assert.equal(await b.evaluate(`${panel}.querySelectorAll('[aria-label="Round summary"]').length`), 1);
	for (const count of ["3 selected", "1 deferred", "1 unanswered", "2 notes"]) {
		assert.ok(await b.evaluate(`${bar}.innerText.includes('${count}')`), count);
	}
	await b.evaluate(`${panel}.scrollIntoView({block:'start'})`);
	assert.equal(await b.evaluate(`getComputedStyle(${bar}).position`), "static", "Round footer never floats over its questions");
	assert.ok(await b.evaluate(`${bar}.getBoundingClientRect().top >= ${group("Q5")}.getBoundingClientRect().bottom`),
		"The final question stays above the actions, even with a short viewport");
	const unresolved = `${bar}.querySelector('button[aria-label="1 unanswered · Go to question Q5"]')`;
	const visible = (element) => `(() => {
		const el=${element}, r=el.getBoundingClientRect();
		return el.contains(document.elementFromPoint(r.x+r.width/2, r.y+r.height/2));
	})()`;
	await b.evaluate(`${unresolved}.scrollIntoView({block:'center'})`);
	await wait(visible(unresolved));
	await b.evaluate(`${unresolved}.focus()`);
	await b.enter();
	await wait(
		`document.activeElement.innerText.includes('Discuss sharing?') && document.activeElement !== document.body && ${visible("document.activeElement")}`,
	);
	await b.evaluate(`${panel}.scrollIntoView({block:'start'})`);
	await b.evaluate(`${unresolved}.scrollIntoView({block:'center'})`);
	await wait(visible(unresolved));
	const { x, y, width, height } = await b.box(`${scope}button[aria-label="1 unanswered · Go to question Q5"]`);
	await b.call("Input.dispatchTouchEvent", {
		type: "touchStart",
		touchPoints: [{ x: x + width / 2, y: y + height / 2 }],
	});
	await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
	await wait(`${visible("document.activeElement")} && document.activeElement.innerText.startsWith('Q5 ·')`);
	await choose("Q5", "No");
	await wait(`${bar}.innerText.includes('4 selected') && !${panel}.hasAttribute('data-draft-unsynced')`);
	const inline = `${panel}.querySelector('pre[aria-label="Reply preview"]')`;
	const editor = `${panel}.querySelector('textarea[aria-label="Reply to Pi"]')`;
	async function ready(text) {
		assert.ok(await b.evaluate(`!${submit}.disabled`), "Choosing explicitly is enough; editing is optional");
		assert.ok(await b.evaluate(`!${editor} && ${inline}?.checkVisibility()`));
		assert.equal(await b.evaluate(`${inline}.textContent`), text);
	}
	const expected =
		"Report preferences\nQ1: Yes\n  Note: Kiểm tra quý I\nQ2: Yes\nQ3: No\nQ4: Decide later (unresolved)\nQ5: No (discussion only, not authorization)\nOverall: Compare last year";
	await ready(expected);
	await click("Review reply");
	await wait(
		`${editor}?.value === ${JSON.stringify(expected)} && document.activeElement === ${editor} && ${visible(editor)}`,
	);
	await choose("Q5", "Decide later");
	await wait(`${bar}.innerText.includes('2 deferred') && !${panel}.hasAttribute('data-draft-unsynced')`);
	await ready(expected.replace("No (discussion only, not authorization)", "Decide later (unresolved)"));
	await choose("Q5", "No");
	await wait(`${bar}.innerText.includes('4 selected') && !${panel}.hasAttribute('data-draft-unsynced')`);
	await ready(expected); // Replacing an answer replaces the preview, never sends it.
	await click("Review reply");
	await wait(`${editor}?.value === ${JSON.stringify(expected)}`);
	const replies = async () =>
		(await entries())
			.filter((e) => e.model?.[0]?.role === "user")
			.map((e) => e.model[0].content.at(-1)?.text)
			.filter((text) => text?.includes(review.title));
	assert.deepEqual(await replies(), []);
	assert.equal(await b.evaluate(`document.body.innerText.includes('Compare trends by week?')`), false);
	await typeNote("Reply to Pi", ".", scope);
	await wait(`${editor}.value === ${JSON.stringify(expected + ".")} && !${submit}.disabled`);
	assert.equal(await b.evaluate(`(() => {
		const pending = ${panel}.hasAttribute('data-draft-unsynced');
		const quiet = !${panel}.innerText.includes('Saving…');
		${submit}.click();
		return pending && quiet;
	})()`), true, "Send can flush a typed edit before quiet autosave, without a saving flash");
	await wait(`${panel}?.innerText.includes('Submitted to Pi')`);
	await wait(`document.body.innerText.includes('Compare trends by week?')`);
	assert.deepEqual(await replies(), [expected + "."]);
	console.log(
		"Verified in-flow Round footer, keyboard and touch jumps, sensitive review, exact delivery and later follow-up.",
	);
}
