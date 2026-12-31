import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export async function reviewMedia({ b, folder, image, png, picture, movie, video, wait, showVideo }) {
	const dialog = "dialog[data-genui-review]";
	const shown = "document.querySelector('dialog[data-genui-review]')";
	const field = "[data-composer] [contenteditable=true]";
	const count = async () => (await readdir(folder)).length;
	const initial = await count();
	const click = async action => {
		const selector = `${dialog} [data-review-action="${action}"]`;
		await wait(`document.querySelector('${selector}')?.disabled === false`);
		await b.click(selector);
	};
	const preview = "document.querySelector('[data-genui-picture]')";
	const photo = "document.querySelector('[data-genui-picture] img[data-image-viewer-picture]')";
	const canvas = `(${photo} ?? ${shown}?.querySelector('[data-ink-stage] [role=img]'))`;
	const box = () => b.evaluate(`(() => { const {x,y,width,height}=${canvas}.getBoundingClientRect(); return {x,y,width,height} })()`);
	async function mark(touch, tap = false) {
		const {x,y,width,height} = await box();
		const start = { x: x + width * (touch ? .70 : .40), y: y + height * (touch ? .16 : .5) };
		const end = tap ? start : { x: x + width * (touch ? .96 : .64), y: y + height * (touch ? .34 : .24) };
		if (touch) {
			for (const [type,touchPoints] of [["touchStart",[start]],["touchMove",[end]],["touchEnd",[]]])
				await b.call("Input.dispatchTouchEvent", { type,touchPoints });
		} else {
			for (const [type,point] of [["mousePressed",start],["mouseMoved",end],["mouseReleased",end]])
				await b.call("Input.dispatchMouseEvent", { type,button:"left",clickCount:1,...point });
		}
		await wait(`!${shown}.querySelector('[data-review-action=undo]').disabled`);
	}
	const open = async () => {
		await wait(`(document.querySelector('figure[data-genui-media="image"]')?.scrollIntoView({block:"center"}), ${picture}?.naturalWidth > 0)`);
		await b.evaluate(`${picture}.scrollIntoView({block:"center"}); ${picture}.closest("button").click()`);
		await wait(`${photo}?.naturalWidth > 0 && !${preview}.hasAttribute('data-starting-style')`);
		await b.evaluate(`Promise.all(${preview}.getAnimations({subtree:true}).map(a=>a.finished.catch(()=>{})))`);
	};

	async function openFrame() {
		await wait(`(document.querySelector('figure[data-genui-media="video"]')?.scrollIntoView({block:"center"}), ${movie}?.readyState >= 2)`);
		await b.click('[data-mark-frame]');
		await wait(`${shown}?.open && ${shown}.querySelector('[data-review-action=note]')`);
	}
	await b.type(field,"Keep the title. Move this left.");
	const draftBefore = await b.text(field);
	await open();
	const scroll = `${picture}.closest('[data-transcript-scroller]').scrollTop`;
	const before = await b.evaluate(scroll);
	assert.ok(await b.evaluate(`!${shown} && !${preview}.querySelector('[data-ink], [data-review-action=attach], input')`));
	await b.screenshot("dist/expand-phone.png");
	async function pinch() {
		const rect = await box();
		const finger = (id, fraction) => ({ id, x: rect.x + rect.width * fraction, y: rect.y + rect.height / 2 });
		for (const [type,touchPoints] of [
			["touchStart", [finger(1,.36)]], ["touchMove", [finger(1,.39)]],
			["touchStart", [finger(1,.39), finger(2,.61)]], ["touchMove", [finger(1,.25), finger(2,.75)]], ["touchEnd", []],
		]) await b.call("Input.dispatchTouchEvent", { type, touchPoints });
		await wait(`${canvas}.getBoundingClientRect().width > ${rect.width * 1.5}`);
	}
	const rect = await box();
	await pinch();
	const oldLeft = (await box()).x;
	const pan = { id:3, x:rect.x + rect.width * .45, y:rect.y + rect.height / 2 };
	for (const [type, touchPoints] of [["touchStart",[pan]],["touchMove",[{...pan,x:pan.x+12}]],["touchMove",[{...pan,x:pan.x+48}]],["touchEnd",[]]])
		await b.call("Input.dispatchTouchEvent", { type, touchPoints });
	await wait(`${canvas}.getBoundingClientRect().x > ${oldLeft + 15}`);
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
	await wait(`${canvas}.getBoundingClientRect().width > ${large.width}`);
	for (const key of ["n", "a", "p", "0"]) {
		for (const type of ["keyDown", "keyUp"]) await b.call("Input.dispatchKeyEvent", {type, key});
	}
	await wait(`${canvas}.getBoundingClientRect().width === ${large.width}`);
	assert.ok(await b.evaluate(`!${shown} && !${preview}.querySelector('input, [data-ink], [data-review-action=attach]')`));
	await b.click('[data-genui-picture] [aria-label="Close preview"]');
	await wait(`!${preview}`);
	assert.equal(await b.text(field), draftBefore);
	assert.equal(await count(), initial);
	await b.size({width:320,height:640,phone:true});
	console.log("Verified view-only expansion, phone pinch, pan, desktop Ctrl+wheel, Fit, close, draft, focus and scroll.");
	await b.evaluate(`(() => {
		const field = document.querySelector('${field}');
		field.focus();
		const range = document.createRange();
		range.selectNodeContents(field);
		getSelection().removeAllRanges();
		getSelection().addRange(range);
	})()`);
	await openFrame();
	await click("box");
	await pinch();
	assert.ok(await b.evaluate(`${shown}.querySelector('[data-review-action=undo]').disabled`), "pinch cancels the first finger's box");
	await click("zoom");
	await click("fit");
	await click("note");
	const at = await box();
	async function gesture(x,y,dx=0,dy=0) {
		const start = {x:at.x+x*at.width, y:at.y+y*at.height};
		const end = {x:start.x+dx*at.width, y:start.y+dy*at.height};
		for (const [type,touchPoints] of [["touchStart",[start]],["touchMove",[end]],["touchEnd",[]]])
			await b.call("Input.dispatchTouchEvent",{type,touchPoints});
	}
	const note = `${shown}.querySelector('input[aria-label="Note"]')`;
	await gesture(.12,.78);
	await wait(note);
	await wait(`document.activeElement === ${note}`);
	await b.type(`${dialog} input`, "Up");
	await click("done");
	await wait(`!${note}`);
	const labelY = .78 - Math.min(.32, Math.max(.16,60/at.height));
	await gesture(.20,labelY,.38,-.10);
	await click("undo");
	await click("redo");
	await gesture(.50,labelY-.10);
	await wait(`${note}?.value === 'Up'`);
	await click("larger");
	await click("mint");
	await click("done");
	await wait(`!${note}`);
	await gesture(.50,labelY-.10);
	await wait(note);
	await click("delete");
	await click("undo");
	await wait(`!${note}`);
	await click("ink");
	await click("red");
	await click("box");
	await mark(true);
	await b.screenshot("dist/review-phone.png");
	const main = "document.querySelector('[data-composer]')";
	await b.evaluate(`(() => {
		const send = XMLHttpRequest.prototype.send;
		XMLHttpRequest.prototype.send = function(file) {
			if (!file?.name?.startsWith("marked-frame-")) return send.call(this, file);
			XMLHttpRequest.prototype.send = send;
			this.dispatchEvent(new Event("error"));
		};
	})()`);
	await click("attach");
	await wait(`${shown}?.innerText.includes("Couldn’t attach")`);
	assert.equal(await count(), initial, "a failed transfer leaves the marks and draft intact");
	await b.evaluate(`(() => {
		const send = XMLHttpRequest.prototype.send;
		XMLHttpRequest.prototype.send = function(file) {
			if (file?.name?.startsWith("marked-frame-")) {
				XMLHttpRequest.prototype.send = send;
				this.addEventListener("load", () => { ${main}.inert = true; }, { once: true });
			}
			return send.call(this, file);
		};
	})()`);
	await b.evaluate(`(() => {const button=${shown}.querySelector('[data-review-action=attach]');button.click();button.click()})()`);
	await wait(`${shown}?.innerText.includes("Uploaded to this session")`);
	assert.equal(await count(), initial + 1);
	assert.doesNotMatch(await b.text(field), /marked-frame-/);
	await click("close");
	await wait(`${shown}.innerText.includes("Leave the uploaded copy")`);
	await click("stay");
	await b.evaluate(`${main}.inert = false`);
	await click("attach");
	await wait(`!${shown}`);
	assert.equal(await count(), initial + 1);
	const draft = await b.text(field);
	assert.match(draft, /Keep the title\. Move this left\./);
	assert.match(draft, /marked.*png/);
	const file = (await readdir(folder)).find(name=>name.endsWith(".png") && name.includes("marked-frame-"));
	assert.ok(file);
	const copy = await readFile(join(folder,file));
	assert.equal(copy.readUInt32BE(16),160);
	assert.equal(copy.readUInt32BE(20),90);
	const {bounds, target} = await b.evaluate(`(async () => {
		const img = new Image();
		img.src = "data:image/png;base64,${copy.toString("base64")}";
		await img.decode();
		const c = document.createElement("canvas");
		c.width=img.width; c.height=img.height;
		const ctx = c.getContext("2d");
		ctx.drawImage(img,0,0);
		const pixels=ctx.getImageData(0,0,c.width,c.height).data;
		let left=Infinity, top=Infinity, right=0, bottom=0;
		for(let i=0;i<pixels.length;i+=4) {
			if(pixels[i]!==255 || pixels[i+1]!==81 || pixels[i+2]!==45) continue;
			const x=i/4%c.width,y=Math.floor(i/4/c.width);
			left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
		}
		return {bounds:[left,top,right,bottom],target:[...ctx.getImageData(19,70,1,1).data]};
	})()`);
	assert.deepEqual(target, [98,236,198,255], "the moved mint callout still points at the original source pixel");
	assert.ok(bounds.every((value,i)=>Math.abs(value-[112,14,154,31][i])<3), JSON.stringify(bounds));
	assert.deepEqual(await readFile(image),png);
	await b.size({width:1280,height:820,phone:false});
	await showVideo();
	await b.evaluate(`${movie}.muted=true; void ${movie}.play()`);
	await wait(`${movie}.currentTime > 0.1`);
	await openFrame();
	await click("box");
	await mark(false);
	await click("attach");
	await wait(`!${shown}`);
	assert.equal(await count(), initial + 2);
	assert.match(await b.text(field),/marked-frame-/);
	assert.match(await b.text(field),/Keep the title/);
	assert.ok((await b.text(field)).split("marked-frame-").length >= 3);
	await openFrame();
	await click("pen");
	await mark(false);
	await click("undo");
	await wait(`${shown}.querySelector('[data-review-action=undo]').disabled`);
	await click("arrow");
	await mark(false);
	await click("text");
	await mark(false, true);
	await wait(`${shown}.querySelector("input")`);
	await b.type(`${dialog} input`, "Shift this");
	await click("done");
	await b.screenshot("dist/review-desktop.png");
	await click("undo");
	assert.ok(await b.evaluate(`!${shown}.querySelector('[data-review-action=undo]').disabled`), "the arrow remains after undoing the label");
	const originalMovie = await readFile(video);
	await writeFile(video, Buffer.concat([originalMovie, Buffer.from("changed")]));
	await click("attach");
	await wait(`${shown}?.innerText.includes("Nothing was uploaded")`);
	await writeFile(video, originalMovie);
	await click("close");
	await click("discard");
	await wait(`!${shown}`);
	assert.equal(await count(), initial + 2);
	console.log("Verified video frame ink placement, source change, upload failure, blocked draft recovery, double click and two attachments in one unsent draft.");
}
