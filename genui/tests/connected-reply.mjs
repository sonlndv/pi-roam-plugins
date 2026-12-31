import assert from "node:assert/strict";

export const lessons = {
	kind: "answer",
	title: "Lesson plans",
	sections: [
		{ kind: "estimate", id: "lesson", title: "Pay per lesson", unit: "lessons", quantity: 40, rate: 25 },
		{ kind: "comparison", id: "options", title: "Costs", estimate: "lesson", fixedLabel: "Pass", fixed: 1200 },
	],
	questions: [{ id: "Q1", prompt: "Which plan?", options: [{ label: "Pay per lesson" }, { label: "Pass" }] }],
};

export async function connectedReply({ b, wait, scoped, typeNote, entries }) {
	const panel = `document.querySelector('dialog[aria-label="Lesson plans"]')`;
	const comparison = `${panel}?.querySelector('[aria-label="Costs"]')?.innerText`;
	const preview = `${panel}?.querySelector('textarea[aria-label="Reply to Pi"]')?.value`;
	const draft = "Draft unrelated to this card";
	const composer = `document.querySelector('[data-composer] [contenteditable=true]')?.innerText`;
	const expected =
		"Lesson plans\nQ1: Pay per lesson\n  Note: Kiểm tra giá\nEstimate · Pay per lesson: 40 lessons × $25 = $1,000";
	const click = (label) => scoped(lessons.title, label);
	await wait(panel);
	await b.evaluate(`${panel}.scrollIntoView({block:'center'})`);
	await wait(`${comparison}?.includes('$1,000') && ${comparison}?.includes('$1,200')`);
	// Keep the browser wide while the transcript pane or the type size changes.
	const { DESKTOP, PHONE } = await import("@earendil-works/pi-roam/v1/testing");
	await b.size(DESKTOP);
	await wait(`innerWidth === ${DESKTOP.width} && ${comparison}?.includes('$1,000')`);
	const layouts = await b.evaluate(`(() => {
		const card = ${panel};
		const box = selector => card.querySelector(selector).getBoundingClientRect();
		function layout() {
			const estimate = box('section[aria-label="Pay per lesson"]');
			const costs = box('section[aria-label="Costs"]');
			const choices = box('[role=radiogroup]');
			if (card.scrollWidth > card.clientWidth + 1) return 'overflow';
			if (choices.top >= costs.bottom) return 'stacked';
			return choices.left >= estimate.right && choices.left >= costs.right ? 'paired' : 'overlap';
		}
		const wide = layout();
		card.style.inlineSize = '42rem';
		const compact = layout();
		card.style.inlineSize = '35rem';
		const narrow = layout();
		card.style.removeProperty('inline-size');
		card.style.setProperty('--semantic-typography-ui-primary', '24px/1.4 var(--semantic-font-family-ui)');
		const enlarged = layout();
		card.style.removeProperty('--semantic-typography-ui-primary');
		return { wide, compact, narrow, enlarged };
	})()`);
	assert.deepEqual(layouts, { wide: "paired", compact: "paired", narrow: "stacked", enlarged: "stacked" });
	await b.size(PHONE);
	await wait(`innerWidth === ${PHONE.width} && ${comparison}?.includes('$1,000')`);
	await click("Review reply");
	await wait(`${preview} === "Lesson plans"`);
	await click("Include estimate");
	await click("Pay per lesson");
	await click("Add note");
	await typeNote("Note for Q1", "Kiểm tra giá", `dialog[aria-label="Lesson plans"] `);
	await wait(`${preview} === ${JSON.stringify(expected)}`);
	await b.evaluate(`(() => {
		const input=${panel}.querySelector('input[aria-label="Quantity (lessons)"]');
		input.focus(); input.select(); document.execCommand('insertText',false,'60');
	})()`);
	await wait(
		`${comparison}?.includes('$1,500') && ${comparison}?.includes('$1,200') && !${panel}.hasAttribute('data-draft-unsynced')`,
	);
	assert.equal(await b.evaluate(preview), expected);
	await b.reload();
	await wait(`document.querySelector('[data-transcript-answer="final"]')`);
	await b.evaluate(`(() => {
		for(let el=document.querySelector('[data-transcript-answer="final"]');el;el=el.parentElement) {
			if(el.scrollHeight>el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop=el.scrollHeight;
		}
	})()`);
	await wait(panel);
	await b.evaluate(`${panel}.scrollIntoView({block:'center'})`);
	await click("Review reply");
	await wait(`${preview} === ${JSON.stringify(expected)}`);
	await wait(`${composer}?.includes(${JSON.stringify(draft)})`);
	const before = await b.evaluate(composer);
	assert.equal(
		await b.evaluate(`[...${panel}.querySelectorAll('button')].filter(el=>el.textContent.trim()==='Send reply').length`),
		1,
	);
	await click("Close review");
	await click("Review reply");
	const editor = `${panel}.querySelector('textarea[aria-label="Reply to Pi"]')`;
	await wait(`${editor}?.value === ${JSON.stringify(expected)}`);
	await wait(`[...${panel}.querySelectorAll('button')].some(el=>el.innerText.trim()==='Send reply' && !el.disabled)`);
	await click("Send reply");
	await wait(`${panel}?.innerText.includes('Submitted to Pi')`);
	await b.evaluate(`${panel}.scrollIntoView({block:'start'})`);
	await wait(`document.body.innerText.includes('Lesson reply received.')`);
	assert.equal(await b.evaluate(composer), before);
	const replies = (await entries())
		.filter((e) => e.model?.[0]?.role === "user")
		.map((e) => e.model[0].content.at(-1)?.text);
	assert.deepEqual(
		replies.filter((text) => text?.includes("Lesson plans")),
		[expected],
	);
	assert.equal(replies.filter((text) => text?.includes("Q1: Yes") && text.includes("Use 2026")).length, 1);
	console.log(
		"Verified linked estimate, frozen contribution, private reload, exact native submission and unrelated draft.",
	);
}
