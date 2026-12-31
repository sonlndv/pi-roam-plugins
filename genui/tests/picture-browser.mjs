import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

export async function checkPicture({ b, folder, image, png, picture, wait }) {
	const shown = "document.querySelector('dialog[data-genui-review]')";
	const field = "[data-composer] [contenteditable=true]";
	const count = async () => (await readdir(folder)).length;
	const initial = await count();
	const preview = "document.querySelector('[data-genui-picture]')";
	const photo = "document.querySelector('[data-genui-picture] img[data-image-viewer-picture]')";
	const box = () => b.evaluate(`(() => { const {x,y,width,height}=${photo}.getBoundingClientRect(); return {x,y,width,height} })()`);
	const open = async () => {
		await wait(`(document.querySelector('figure[data-genui-media="image"]')?.scrollIntoView({block:"center"}), ${picture}?.naturalWidth > 0)`);
		await b.evaluate(`${picture}.scrollIntoView({block:"center"}); ${picture}.closest("button").click()`);
		await wait(`${photo}?.naturalWidth > 0 && !${preview}.hasAttribute('data-starting-style')`);
		await b.evaluate(`Promise.all(${preview}.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))`);
	};

	await b.type(field,"Keep the title. Move this left.");
	const draftBefore = await b.text(field);
	await open();
	const scroll = `${picture}.closest('[data-transcript-scroller]').scrollTop`;
	const before = await b.evaluate(scroll);
	assert.ok(await b.evaluate(`!${shown} && !${preview}.querySelector('[data-ink], [data-review-action=attach], [data-open-file], input')`));
	await b.screenshot("dist/expand-phone.png");
	async function pinch() {
		const rect = await box();
		const finger = (id, fraction) => ({ id, x: rect.x + rect.width * fraction, y: rect.y + rect.height / 2 });
		for (const [type,touchPoints] of [
			["touchStart", [finger(1,.36)]], ["touchMove", [finger(1,.39)]],
			["touchStart", [finger(1,.39), finger(2,.61)]], ["touchMove", [finger(1,.25), finger(2,.75)]], ["touchEnd", []],
		]) await b.call("Input.dispatchTouchEvent", { type, touchPoints });
		await wait(`${photo}.getBoundingClientRect().width > ${rect.width * 1.5}`);
	}
	const rect = await box();
	await pinch();
	const oldLeft = (await box()).x;
	const pan = { id:3, x:rect.x + rect.width * .45, y:rect.y + rect.height / 2 };
	for (const [type, touchPoints] of [["touchStart",[pan]],["touchMove",[{...pan,x:pan.x+12}]],["touchMove",[{...pan,x:pan.x+48}]],["touchEnd",[]]])
		await b.call("Input.dispatchTouchEvent", { type, touchPoints });
	await wait(`${photo}.getBoundingClientRect().x > ${oldLeft + 15}`);
	await b.escape();
	await wait(`!${preview}`);
	assert.equal(await count(), initial, "viewing never uploads");
	assert.ok(await b.evaluate(`document.activeElement === ${picture}.closest('button')`));
	assert.equal(await b.evaluate(scroll), before, "closing restores the same transcript position");
	assert.equal(await b.text(field), draftBefore);
	assert.deepEqual(await readFile(image), png);
	await b.size({width:1280,height:820,phone:false});
	await open();
	const large = await box();
	await b.screenshot("dist/expand-desktop.png");
	await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", modifiers:2, deltaX:0, deltaY:-250, x:640, y:410 });
	await wait(`${photo}.getBoundingClientRect().width > ${large.width}`);
	for (const key of ["n", "a", "p", "0"]) {
		for (const type of ["keyDown", "keyUp"]) await b.call("Input.dispatchKeyEvent", {type, key});
	}
	await wait(`${photo}.getBoundingClientRect().width === ${large.width}`);
	assert.ok(await b.evaluate(`!${shown} && !${preview}.querySelector('input, [data-ink], [data-review-action=attach], [data-open-file]')`));
	await b.click('[data-genui-picture] [aria-label="Close preview"]');
	await wait(`!${preview}`);
	assert.equal(await b.text(field), draftBefore);
	assert.equal(await count(), initial);
	await b.size({width:320,height:640,phone:true});
	console.log("Verified view-only expansion, phone pinch, pan, desktop Ctrl+wheel, Fit, close, draft, focus and scroll.");
}
