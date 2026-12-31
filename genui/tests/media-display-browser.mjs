import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { mock } from "node:test";
import { BACKGROUND_CONTEXT as context, callerKeyOf, SIGN_IN_STORAGE, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, Browser, DESKTOP, PHONE, TEST_MODEL_PROVIDER, ids, openPage, owner, person, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { InlineDisplay } from "../media-display.ts";
import { RegisterMediaRequest } from "../media-permissions.ts";
import { RegisterProjectMedia } from "../media.ts";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "genui-display-browser-"));
const png = await readFile("tests/fixtures/picture-preview.png");
const fence = value => "```genui-media\n" + JSON.stringify(value) + "\n```";
const prompt = '[data-genui-inline-setting="inline"]';
const button = text => `Array.from(document.querySelectorAll('button')).find(e=>e.textContent.trim()===${JSON.stringify(text)})`;
const image = label => `document.querySelector('figure[data-genui-media] img[alt="${label}"]')`;
const movie = `document.querySelector('figure[data-genui-media] video')`;
const frames = [];
let t, probe;
const wait = async (b, expr, goal = expr) => {
	for (let i = 0; i < 140; i++) {
		if (await b.evaluate(`Boolean(${expr})`)) return;
		await new Promise(resolve => setTimeout(resolve, 80));
	}
	throw new Error(`Timed out: ${goal}`);
};
async function press(b, expr) {
	await wait(b, `${expr} && !${expr}.disabled`);
	await b.evaluate(`${expr}.focus()`);
	await wait(b, `${expr} === document.activeElement`);
	await b.enter();
}
const durationChoices = [
	["hour", "In 1 hour", "Allow for 1 hour"],
	["takeBack", "When I take it back", "Allow until I take it back"],
	["minutes", "In 15 minutes", "Allow for 15 minutes"],
	["hours", "In 4 hours", "Allow for 4 hours"],
	["day", "In a day", "Allow for a day"],
	["week", "In a week", "Allow for a week"],
];
const durationOption = value => `document.querySelector('[data-pick-option="${value}"]')`;
async function assertDurationOptions(b, layout, selected = "hour") {
	await wait(b, `${durationOption(selected)} && (() => {
		const list = ${durationOption(selected)}.closest('[data-pick-sheet], [role="menu"]');
		return list && list.getAnimations({ subtree: true }).length === 0;
	})()`, `${layout}: the native duration chooser has finished opening`);
	const { rows, overflow } = await b.evaluate(`(() => {
		const rows = [...document.querySelectorAll('[data-pick-option]')].map(row => {
			const label = document.createTreeWalker(row, NodeFilter.SHOW_TEXT).nextNode();
			const range = document.createRange();
			range.selectNodeContents(label);
			let left = 0, right = innerWidth, top = 0, bottom = innerHeight;
			for (let el = label.parentElement; el; el = el.parentElement) {
				const box = el.getBoundingClientRect(), style = getComputedStyle(el);
				if (el === row || style.overflowX !== 'visible') { left = Math.max(left, box.left); right = Math.min(right, box.right); }
				if (el === row || style.overflowY !== 'visible') { top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom); }
			}
			const lines = [...range.getClientRects()];
			const visible = lines.length > 0 && lines.every(rect => {
				const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
				return rect.width > 0 && rect.left >= left - 1 && rect.right <= right + 1 &&
					rect.top >= top - 1 && rect.bottom <= bottom + 1 && row.contains(hit);
			});
			return { value: row.dataset.pickOption, title: label.textContent.trim(), visible,
				selected: row.getAttribute('aria-current') === 'true' || row.getAttribute('aria-checked') === 'true' };
		});
		return { rows, overflow: document.documentElement.scrollWidth - innerWidth };
	})()`);
	assert.deepEqual(rows.map(({ value, title }) => [value, title]), durationChoices.map(([value, title]) => [value, title]));
	assert.deepEqual(rows.filter(row => row.selected).map(row => row.value), [selected], `${layout}: exactly the selected duration is marked`);
	const clipped = rows.filter(row => !row.visible).map(row => row.title);
	if (process.env.GENUI_DISPLAY_SHOTS) await b.screenshot(join(process.env.GENUI_DISPLAY_SHOTS, `${layout}.png`));
	assert.deepEqual(clipped, [], `${layout}: every duration label must be fully visible and hit-testable`);
	assert.ok(overflow <= 1, `${layout}: no horizontal page overflow (${overflow}px)`);
}
async function show(b, target, ready = "true") {
	let previous, wheeled;
	for (let i = 0; i < 140; i++) {
		const state = await b.evaluate(`(() => {
			const el = ${target};
			const scroll = el?.closest('[data-transcript-scroller]');
			if (!scroll) return false;
			const r = el.getBoundingClientRect(), v = scroll.getBoundingClientRect();
			const top=Math.max(0,v.top), bottom=Math.min(innerHeight,v.bottom);
			const x=v.left+v.width/2, y=(top+bottom)/2;
			if (!scroll.contains(document.elementFromPoint(x,y))) return false;
			if (r.top < bottom && r.bottom > top) return Boolean(${ready});
			return {x,y,deltaY:r.top+Math.min(35,r.height/2)-y};
		})()`);
		if (state === true) return;
		if (state && !wheeled && JSON.stringify(state) === JSON.stringify(previous)) {
			await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...state });
			wheeled = true;
		}
		previous = state;
		await new Promise(resolve => setTimeout(resolve, 80));
	}
	throw new Error(`Could not see ${target} with ${ready}: ${JSON.stringify(await b.evaluate(`({
		figures: [...document.querySelectorAll('figure[data-genui-media]')].map(x=>x.getBoundingClientRect().toJSON()),
		prompt: document.querySelector(${JSON.stringify(prompt)})?.getBoundingClientRect().toJSON(),
		path: location.pathname, w: innerWidth, h: innerHeight, end: document.body.innerText.slice(-320),
	})`))}`);
}

try {
	const plugin = join(root, "plugin");
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	t = await openPage({ plugins: [plugin, TEST_MODEL_PROVIDER], as: owner, viewport: { ...PHONE, width: 320 }, idleMs: 30_000 }, context);
	const { browser: b, server, as, origin } = t;
	const client = await server.client(as, context);
	const by = { kind: "person", person: as.person };
	const keep = (await server.host.registry(MachineConnections, context)).value;
	const folders = await Promise.all(["design-one", "design-two", "global-design"].map(async name => {
		const folder = join(server.home, name);
		await mkdir(folder);
		return folder;
	}));
	const { pi, machine, scopes } = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const scopes = [];
		for (const [i, folder] of folders.entries()) {
			const parent = i === 2 ? pi : (await makeWorkspace(things, Project, { workspace: pi, by, name: `Design project ${i + 1}`, input: { folder, machine } }, ctx)).workspace;
			const { workspace: session } = await makeWorkspace(things, SessionWorkspace, {
				workspace: parent, name: `Media checks ${i + 1}`, by, input: { location: { kind: "folder", location: { machine, folder } } },
			}, ctx);
			const gives = await ctx.get(Gives, { workspace: session, callerKey: callerKeyOf(by) });
			const rows = await until(gives.answers, value => Object.values(value).some(row => row.kind === AgentKind.name), ctx);
			const agent = Object.entries(rows).find(([, row]) => row.kind === AgentKind.name)[0];
			const at = await reachMachine(things, keep, session, machine, ctx);
			const path = targetPath(parent === pi ? [pi, session] : [pi, parent, session], { kind: "workspace", workspace: session });
			scopes.push({ session, agent, folder, path, at });
		}
		return { pi, machine, scopes };
	}, context);
	const [first, next, global] = scopes;
	const originals = [];
	async function project(scope, label) {
		const path = join(scope.folder, `${label}.png`), id = uuidv7();
		await writeFile(path, png);
		originals.push(path);
		const worker = await server.client({ kind: "worker", session: scope.session }, context);
		await worker.root(async ctx => (await ctx.get(RegisterProjectMedia, { workspace: scope.session })).register({
			conversation: "1", cwd: scope.folder, id, kind: "image", path,
		}, ctx), context);
		return fence({ projectRef: id, kind: "image", label });
	}
	async function upload(scope, filename, label, kind) {
		const dir = join(scope.at.uploads, scope.session);
		await mkdir(dir, { recursive: true });
		const path = join(dir, filename);
		await (kind === "image" ? writeFile(path, png) : cp("tests/fixtures/silent-preview.webm", path));
		originals.push(path);
		return fence({ path, kind, label });
	}
	const pictures = await Promise.all(["Desktop dark", "Desktop light", "Phone sidebar"].map(label => project(first, label)));
	const otherImage = await upload(next, "12345678-picture.png", "Second project", "image");
	const globalVideo = await upload(global, "12345678-video.webm", "Global video", "video");
	const mixProject = await project(first, "Project once");
	const mixUpload = await upload(first, "12345678-mixed.png", "Upload once", "image");
	const requestRef = uuidv7();
	const originWorker = await server.client({ kind: "worker", session: first.session }, context);
	await originWorker.root(async ctx => (await ctx.get(RegisterMediaRequest, { workspace: first.session })).register({
		id: requestRef, kind: "image", conversation: "1",
	}, ctx), context);
	const mix = [mixProject, mixUpload, fence({ requestRef, kind: "image", label: "Private once" })].join("\n\n");
	async function turn(scope, answer, name) {
		const provider = await testModelProvider(server, { workspace: pi, by: as, name, script: [answer] }, context);
		await client.root(async ctx => {
			await withTicks(await ctx.get(AgentKind.contract, { workspace: scope.session, thing: scope.agent }), "configure")
				.setModel({ conversation: "1", model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
			await withTicks(await ctx.get(AgentConversation, { session: scope.session, conversation: "1" }), "send")
				.submit({ parts: [name], whenBusy: "followUp", requestId: uuidv7() }, ctx);
		}, context);
	}
	async function anotherPage(reader, path) {
		const { token } = await server.host.root(async ctx => (await ctx.get(SignIns, {})).issue({
			person: reader.person, name: reader.name, provider: "test", subject: reader.person, label: "Disposable display reader", kind: "browser",
		}, ctx), context);
		const page = await Browser.start(); frames.push(page);
		await page.size(DESKTOP);
		await page.open(`${origin}/_pi-roam/signed-in`);
		await page.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
		await page.open(origin + path);
		return page;
	}
	const checks = new Set();
	const canonical = first.at.env.canonicalPath.bind(first.at.env);
	probe = mock.method(first.at.env, "canonicalPath", (file, ctx) => {
		if (originals.includes(file)) checks.add(file);
		return canonical(file, ctx);
	});
	await b.call("Page.addScriptToEvaluateOnNewDocument", { source: `{
		window.mediaRpc = { resolve: 0, download: 0 };
		const originalSend = WebSocket.prototype.send;
		const decode = new TextDecoder();
		// Chord v1 sends method positions and UTF-8 JSON arguments in binary call frames.
		// The three-image fixture's resolver and Files.download have distinct required fields.
		WebSocket.prototype.send = function(data) {
			const text = typeof data === 'string' ? data : data instanceof ArrayBuffer || ArrayBuffer.isView(data) ? decode.decode(data) : '';
			if (text.includes('"kind":"image"') && (text.includes('"id":') || text.includes('"path":'))) mediaRpc.resolve++;
			if (text.includes('"lasts":"day"') && text.includes('"path":')) mediaRpc.download++;
			return originalSend.call(this, data);
		};
	}` });
	await t.open(first.path);
	await b.evaluate("document.documentElement.style.fontSize='200%'");
	await turn(first, pictures.join("\n\n"), "Show desktop dark, desktop light and phone sidebar");
	await show(b, `document.querySelector(${JSON.stringify(prompt)}) ?? document.querySelector('figure[data-genui-media]')`, `document.querySelector(${JSON.stringify(prompt)})`);
	assert.equal(await b.evaluate(`document.querySelectorAll(${JSON.stringify(prompt)}).length`), 1);
	assert.equal(checks.size, 0, "No file checks before consent");
	assert.deepEqual(await b.evaluate("mediaRpc"), { resolve: 0, download: 0 }, "No resolve or download RPC before consent");
	assert.ok(await b.evaluate(`!document.querySelector('figure[data-genui-media] :is(img,video)')`));
	assert.ok(await b.evaluate(`(() => { const box=document.querySelector(${JSON.stringify(prompt)}); return box.scrollWidth<=box.clientWidth+1; })()`), "No horizontal clipping at 320px and 200% text");
	const inlineEnds = `Array.from(document.querySelectorAll('${prompt} button')).find(e=>e.textContent.trim().startsWith('Ends'))`;
	await press(b, inlineEnds);
	await assertDurationOptions(b, "phone-320-200");
	await b.escape();
	await wait(b, `!${durationOption("hour")} && document.activeElement===${inlineEnds}`, "Escape restores focus to Ends on the phone");
	await b.evaluate("document.documentElement.style.fontSize='100%'");
	await b.enter();
	await assertDurationOptions(b, "phone-320-100");
	await b.escape();
	await wait(b, `!${durationOption("hour")} && document.activeElement===${inlineEnds}`);
	await b.evaluate("document.documentElement.style.fontSize='200%'");
	await b.enter();
	await wait(b, durationOption("minutes"));
	await press(b, durationOption("minutes"));
	await wait(b, `!${durationOption("minutes")} && document.activeElement===${inlineEnds}`, "Selecting a duration restores focus to Ends on the phone");
	assert.equal(checks.size, 0, "Duration choice alone does not resolve originals");
	await press(b, button("Allow for 15 minutes"));
	await wait(b, `document.activeElement?.matches('[data-genui-display-status]') && document.activeElement.textContent.trim()==='Inline media is enabled.'`, "Allow returns focus to the exact stable status");
	await wait(b, `${image("Desktop dark")}?.naturalWidth > 0`);
	assert.equal(await b.evaluate(`!!${image("Desktop light")} || !!${image("Phone sidebar")}`), false, "Unvisited carousel images do not load");
	await press(b, `document.querySelector('[data-media-gallery] button[aria-label="Grid"]')`);
	for (const label of ["Desktop dark", "Desktop light", "Phone sidebar"]) {
		const figure = `[...document.querySelectorAll('figure[data-genui-media]')].find(el=>el.querySelector('figcaption')?.textContent===${JSON.stringify(label)})`;
		await show(b, figure, `${image(label)}?.naturalWidth > 0`);
		const bytes = await b.evaluate(`fetch(${image(label)}.src).then(r=>r.arrayBuffer()).then(b=>Array.from(new Uint8Array(b)))`);
		assert.deepEqual(Buffer.from(bytes), png, label);
	}
	assert.equal(checks.size, 3, "Each known original was resolved only after approval");
	const rpc = await b.evaluate("mediaRpc");
	assert.ok(rpc.resolve >= 3 && rpc.download >= 3, "Witness actual resolver and download invocations after Allow");
	await b.size(DESKTOP);
	await t.open(next.path); await turn(next, otherImage, "Show the second project image");
	await wait(b, `${image("Second project")}?.naturalWidth>0`);
	assert.ok(await b.evaluate(`!document.querySelector(${JSON.stringify(prompt)}) && !document.querySelector('[data-files-picker]')`));
	await t.open(global.path); await turn(global, globalVideo, "Show a video in Global");
	await wait(b, `${movie}?.videoWidth>0`);
	assert.ok(await b.evaluate(`!document.querySelector(${JSON.stringify(prompt)}) && ${movie}.paused && !${movie}.autoplay`));
	await b.evaluate(`(async()=>{window.oldVideo=${movie}; oldVideo.muted=true; oldVideo.loop=true; await oldVideo.play()})()`);
	const other = await anotherPage(as, "/?modal=pi.chrome.me/inline-media");
	await wait(other, `document.body.innerText.includes('On for you across this Pi until')`);
	const lateId = uuidv7(), declinedId = uuidv7(), lateImage = image("Delayed private image");
	const lateWorker = await server.client({ kind: "worker", session: next.session }, context);
	await lateWorker.root(async ctx => {
		const register = await ctx.get(RegisterMediaRequest, { workspace: next.session });
		for (const id of [lateId, declinedId]) await register.register({ id, conversation: "1", kind: "image" }, ctx);
	}, context);
	await writeFile(join(next.folder, "delayed.png"), png);
	const late = await anotherPage(as, next.path);
	await turn(next, [fence({ requestRef: lateId, label: "Delayed private image", kind: "image" }),
		fence({ requestRef: declinedId, label: "Private image to decline", kind: "image" })].join("\n\n"), "Show optional private preview");
	const lateSlot = `[...document.querySelectorAll('figure[data-genui-media]')].find(f=>f.querySelector('figcaption')?.textContent==='Delayed private image')`;
	await press(late, `${lateSlot}?.querySelector('summary')`);
	await press(late, button("Choose a file…"));
	await press(late, `document.querySelector('[data-files-entry="design-two"]')`);
	await press(late, `document.querySelector('[data-files-entry="delayed.png"]')`);
	await late.call("Fetch.enable", { patterns: [{ resourceType: "Image" }] });
	await press(late, button("Allow once"));
	await wait(late, `${lateImage}?.src && !${lateImage}.complete`, "A spent one-time image response is held by Chromium");
	const reviewing = await anotherPage(as, first.path);
	await show(reviewing, "document.querySelector('figure[data-genui-media]')", `${image("Desktop dark")}?.naturalWidth > 0`);
	await reviewing.evaluate(`${image("Desktop dark")}.closest("button").click()`);
	const expanded = label => `document.querySelector('[data-genui-picture] [data-current] img[alt="${label}"]')?.naturalWidth > 0`;
	await wait(reviewing, expanded("Desktop dark"));
	await reviewing.click('[data-genui-picture] [aria-label="Next image"]');
	await wait(reviewing, expanded("Desktop light"));
	await press(other, button("Take back inline display"));
	await wait(reviewing, `!document.querySelector('[data-genui-picture], [data-media-gallery] img')`, "Withdrawal closes an expanded preview");
	await wait(b, `!${movie} && !oldVideo.isConnected && oldVideo.paused && !oldVideo.hasAttribute('src')`, "Withdrawal from a second sign-in stops Global video");
	assert.ok(await b.evaluate(`document.body.innerText.includes('Inline pictures and videos are off for you.') && !!${button("Media access")}`));
	await wait(late, `!${lateImage} && document.body.innerText.includes('off for you')`, "Global withdrawal removes a pending private image");
	await late.call("Fetch.disable");
	const prefs = `document.querySelector('[data-genui-inline-setting="preferences"]')`;
	const prefsEnds = `Array.from(${prefs}.querySelectorAll('button')).find(e=>e.textContent.trim().startsWith('Ends'))`;
	await wait(other, button("Change inline display"), "Preferences reflects withdrawal before retaining its focus target");
	await other.evaluate(`window.changeTrigger=${button("Change inline display")}; void 0;`);
	await press(other, "changeTrigger");
	await wait(other, prefsEnds, "Change mounts the native duration editor");
	const handoff = await other.evaluate(`({ oldMounted:changeTrigger.isConnected, onEnds:document.activeElement===${prefsEnds}, focused:document.activeElement?.tagName })`);
	assert.deepEqual({ oldMounted: handoff.oldMounted, onEnds: handoff.onEnds }, { oldMounted: false, onEnds: true }, `Change must hand keyboard focus to Ends, not ${handoff.focused}`);
	await other.enter();
	await wait(other, durationOption("hour"), "Enter opens native Ends without a scripted focus move");
	await assertDurationOptions(other, "desktop-1280-100");
	await other.escape();
	await wait(other, `!${durationOption("hour")} && document.activeElement===${prefsEnds}`, "Escape restores focus to Ends on desktop");
	for (const [value, , action] of [...durationChoices.slice(1), durationChoices[0]]) {
		await other.enter();
		await press(other, durationOption(value));
		await wait(other, `!${durationOption(value)} && document.activeElement===${prefsEnds}`, `${value}: keyboard selection restores focus to Ends`);
		assert.equal(await other.evaluate(`${prefs}.querySelector('[data-inline-display-action="allow"]').textContent.trim()`), action);
	}
	await press(other, `${prefs}.querySelector('[data-inline-display-action="allow"]')`);
	await wait(late, `${lateSlot}?.textContent.includes('One-time preview used') && !${lateImage}`, "A delayed response cannot redisplay or replay its spent claim after re-enable");
	await other.evaluate(`window.settingsNav=[...${prefs}.closest('[data-me]').querySelectorAll('button,a[href]')].find(e=>e.offsetHeight && !e.disabled && !${prefs}.contains(e)); settingsNav.focus({preventScroll:true}); void 0;`);
	assert.ok(await other.evaluate("document.activeElement===settingsNav"));
	await client.root(async ctx => {
		const display = await ctx.get(InlineDisplay, {});
		const { revision } = await display.sync({}, ctx);
		await display.choose({ mode: "blocked", expectedRevision: revision }, ctx);
	}, context);
	await wait(other, `${prefs}.textContent.includes('off across this Pi')`);
	assert.ok(await other.evaluate("settingsNav.isConnected && document.activeElement===settingsNav"), "A second sign-in’s display change leaves unrelated Preferences navigation focused");

	const viewer = await person(server, { name: "Independent display reader", in: [first.session, next.session], role: "viewer" }, context);
	const unknown = await anotherPage(viewer, next.path);
	await wait(unknown, `${lateSlot}?.closest('[data-transcript-answer]')?.textContent.includes('This preview isn’t available here.')`);
	const standalone = `${lateSlot}?.closest('[data-transcript-answer]')`;
	const standaloneChoice = `${standalone}?.querySelector('[data-genui-private-display]')`;
	const standaloneOnce = async () => {
		await press(unknown, `${standaloneChoice}?.querySelector('summary')`);
		await press(unknown, `${standaloneChoice}?.querySelector('[data-inline-display-action="once"]')`);
	};
	assert.ok(await unknown.evaluate(`!${standalone}.querySelector(${JSON.stringify(prompt)}) && !document.querySelector('[data-files-picker]')`), "An unknown original triggers neither global consent nor a file picker");
	assert.ok(await unknown.evaluate(`${standaloneChoice} && !${standaloneChoice}.open`), "Private-only Ask offers a quiet, collapsed one-answer display choice");
	const svc = await server.client(viewer, context);
	const policy = () => svc.root(async ctx => (await ctx.get(InlineDisplay, {})).sync({}, ctx), context);
	await standaloneOnce();
	assert.equal((await policy()).revision, 0, "Standalone private preview does not require global display");
	const ownFile = `${lateSlot}.querySelector('details button')`;
	await press(unknown, `${lateSlot}.querySelector('summary')`);
	const chooseDelayed = async () => {
		await press(unknown, ownFile);
		await press(unknown, `document.querySelector('[data-files-entry="delayed.png"]')`);
	};
	await chooseDelayed();
	await press(unknown, button("Cancel"));
	await wait(unknown, `!document.querySelector('[data-genui-review]') && document.activeElement===${ownFile} && !${lateImage}`, "Cancel takes nothing and restores focus to the private selection");
	const decline = `[...document.querySelectorAll('figure[data-genui-media]')].find(f=>f.querySelector('figcaption')?.textContent==='Private image to decline')`;
	await press(unknown, `${decline}.querySelector('summary')`);
	await press(unknown, `Array.from(${decline}.querySelectorAll('button')).find(e=>e.textContent.trim()==='Deny')`);
	await wait(unknown, `${decline}.textContent.includes('You denied this request.')`);
	await chooseDelayed();
	await press(unknown, button("Allow once"));
	await wait(unknown, `${lateImage}?.naturalWidth > 0`, "Standalone private approval displays under Ask");
	assert.ok(await unknown.evaluate(`!${image("Second project")}`), "The other answer stays hidden");
	assert.equal((await policy()).revision, 0, "Neither private decision changes the separate display policy");
	await unknown.reload();
	await wait(unknown, `${standaloneChoice} && !${standaloneChoice}.open && !${lateImage}`);
	await standaloneOnce();
	await wait(unknown, `${lateSlot}.textContent.includes('One-time preview used') && !${lateImage} && ${decline}.textContent.includes('You denied this request.')`, "Reload can’t replay the private claim or clear denial");
	await t.open(first.path);
	await turn(first, Array.from({ length: 22 }, (_, i) => `Context paragraph ${i + 1} before the three examples.`).join("\n\n") + "\n\n" + mix, "Show mixed sources");
	const independent = await anotherPage(viewer, first.path);
	await wait(independent, `document.querySelector(${JSON.stringify(prompt)})?.closest('[data-transcript-answer]')?.innerText.includes('Private once')`, "Prompt belongs to the mixed answer");
	await press(independent, button("Show this answer once"));
	await wait(independent, `${image("Project once")}?.naturalWidth>0 && ${image("Upload once")}?.naturalWidth>0`);
	assert.ok(await independent.evaluate(`!${image("Private once")} && !document.querySelector('[data-files-picker]') && !!${button("Choose a file…")}`));
	assert.equal((await policy()).revision, 0, "This answer once does not change Ask");
	const privateSlot = `[...document.querySelectorAll('figure[data-genui-media]')].find(f=>f.querySelector('figcaption')?.textContent==='Private once')`;
	assert.ok(await independent.evaluate(`${privateSlot}.querySelector('details:not([open])') && !${privateSlot}.querySelector('[data-files-picker]')`), "An unbound request offers only a collapsed selection disclosure");
	await press(independent, `${privateSlot}.querySelector('summary')`);
	await press(independent, button("Choose a file…"));
	await press(independent, `document.querySelector('[data-files-entry="Project once.png"]')`);
	await press(independent, button("Allow once"));
	await wait(independent, `${image("Private once")}?.naturalWidth>0`, "Private file requires its own deliberate approval");
	assert.equal((await policy()).revision, 0, "The private file approval also leaves Ask alone");
	await independent.call("Emulation.setFocusEmulationEnabled", { enabled: false });
	await independent.evaluate(`window.lifecycle=[]; for(const type of ['freeze','resume']) document.addEventListener(type,()=>lifecycle.push(type),{once:true});`);
	const { targetId } = await independent.call("Target.createTarget", { url: "about:blank", browserContextId: independent.context, newWindow: false });
	try {
		await independent.call("Target.activateTarget", { targetId });
		await wait(independent, "document.hidden");
		await independent.call("Page.setWebLifecycleState", { state: "frozen" });
		await independent.call("Page.setWebLifecycleState", { state: "active" });
	} finally {
		await independent.call("Page.bringToFront");
		await independent.call("Target.closeTarget", { targetId });
		await independent.call("Emulation.setFocusEmulationEnabled", { enabled: true });
	}
	await wait(independent, `lifecycle.includes('freeze') && lifecycle.includes('resume') && !${image("Private once")} && !${image("Project once")} && !${image("Upload once")}`, "No replay after actual suspension");
	await independent.reload();
	await wait(independent, `document.querySelector(${JSON.stringify(prompt)})`);
	assert.ok(await independent.evaluate(`!${image("Project once")} && !${image("Upload once")} && !${image("Private once")}`));
	await independent.evaluate(`window.oldPrompt=document.querySelector(${JSON.stringify(prompt)}); ${button("Show this answer once")}.focus({preventScroll:true}); window.scrollList=oldPrompt.closest('[data-transcript-scroller]'); void 0;`);
	await wait(independent, "oldPrompt.contains(document.activeElement)");
	const jump = `document.querySelector('[data-transcript-to-end][data-shown] button')`;
	if (!await independent.evaluate(`!!${jump}`)) {
		// Both SDKs may follow the end after reload. Move away before appending enough rows to trim.
		const wheel = await independent.evaluate(`(() => {
			const r=scrollList.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
			return scrollList.contains(document.elementFromPoint(x,y)) && { x,y,deltaY:-250 };
		})()`);
		assert.ok(wheel, "A real wheel gesture targets the transcript");
		await independent.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...wheel });
	}
	await wait(independent, `${jump} && oldPrompt.contains(document.activeElement)`, "Reader is away from the end, still focused in the old prompt");
	// The real Pi list trims at its end after 100 drawn rows. Send chat-only entries (no agent work).
	await client.root(async ctx => {
		const conv = withTicks(await ctx.get(AgentConversation, { session: first.session, conversation: "1" }), "send");
		for (let i = 0; i < 105; i++) await conv.submit({ parts: [`Virtualization fixture ${i + 1}`], to: "people", whenBusy: "followUp", requestId: uuidv7() }, ctx);
	}, context);
	await turn(first, await project(first, "Newest trim picture"), "New visible set after trimming");
	await wait(independent, `[...document.querySelectorAll('figure[data-genui-media] figcaption')].some(e=>e.textContent==='Newest trim picture') && oldPrompt.isConnected`, "The next eligible answer is mounted before the actual trim");
	await wait(independent, jump, "Transcript shows a jump to its new end");
	// The native jump button deliberately preserves keyboard focus during its scroll.
	await independent.evaluate(`${jump}.click()`);
	try {
		await wait(independent, `!oldPrompt.isConnected && document.activeElement?.matches('[data-genui-display-prompt]') && document.activeElement.contains(document.querySelector(${JSON.stringify(prompt)}))`, "Actual Pi trim moves focus to the next eligible prompt");
	} catch (error) {
		throw new Error(JSON.stringify(await independent.evaluate(`({ mounted:oldPrompt.isConnected, focus:document.activeElement?.outerHTML.slice(0,190),
			last:document.body.innerText.includes('Virtualization fixture 105'), upcoming:document.body.innerText.includes('New visible set after trimming'),
			figures:[...document.querySelectorAll('figure[data-genui-media]')].map(e=>[e.textContent,e.getBoundingClientRect().top]),
			prompts:document.querySelectorAll(${JSON.stringify(prompt)}).length, tail:document.body.innerText.slice(-420),
			top:scrollList?.scrollTop, scrollHeight:scrollList?.scrollHeight })`)), { cause: error });
	}
	await wait(independent, `document.querySelectorAll(${JSON.stringify(prompt)}).length === 1`);
	await independent.evaluate(`window.unrelated=[...document.querySelectorAll('button')].find(e=>!e.disabled && e.offsetHeight && !e.closest('[data-transcript]')); unrelated.focus({preventScroll:true}); void 0;`);
	await wait(independent, "document.activeElement===unrelated");
	const last = await project(first, "Focus handoff check");
	await turn(first, Array.from({ length: 22 }, (_, i) => `More context before the new preview, paragraph ${i + 1}.`).join("\n\n") + "\n\n" + last, "Another eligible answer while focus is elsewhere");
	await wait(independent, `document.querySelector(${JSON.stringify(prompt)})?.closest('[data-transcript-answer]')?.innerText.includes('Focus handoff check') && document.querySelectorAll(${JSON.stringify(prompt)}).length === 1`);
	assert.ok(await independent.evaluate("unrelated.isConnected && document.activeElement===unrelated"), "Moving the prompt does not steal focus from an unrelated control");
	await press(independent, button("Block inline media"));
	await wait(independent, `document.activeElement?.matches('[data-genui-display-status]') && document.activeElement.querySelector('[role=status]')?.textContent==='Inline pictures and videos are off for you.' && !document.querySelector(${JSON.stringify(prompt)})`, "Block returns focus to quiet status without repeated prompts");
	await wait(unknown, `!${standaloneChoice} && !${lateImage} && ${standalone}.textContent.includes('off for you.')`, "Block removes the private one-answer option across tabs");
	for (const page of [b, ...frames]) assert.deepEqual(page.errors, []);
	console.log("Verified all six duration labels are visible at 320px (100% and 200% text) and on desktop, with no horizontal overflow, preserved choice meaning, and keyboard focus restored to Ends.");
	console.log("Verified quiet standalone private preview, answer-local display under Ask, cancel and deny, one scoped decode, no other answer or replay after reload, and independent Block.");
	console.log("Verified one personal prompt, three project originals, keyboard 15m at 320px enlarged, propagation to another project and Global, cross-sign-in video and delayed private image withdrawal, mixed answer once isolation, exact trim handoff and no focus theft.");
} finally {
	probe?.mock.restore();
	for (const page of frames) await page.close();
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
