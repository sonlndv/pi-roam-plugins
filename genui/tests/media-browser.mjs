import assert from "node:assert/strict";
import { checkPicture } from "./picture-browser.mjs";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { BACKGROUND_CONTEXT as context, callerKeyOf, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, TEST_MODEL_PROVIDER, ids, openPage, owner, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "genui-media-"));
const plugin = join(root, "plugin");
const png = await readFile("tests/fixtures/reading-list.png");
const caption = "Hình minh họa chi tiết tiếng Việt. ".repeat(6) + "DữLiệu".repeat(32);
const fence = (path, label, kind = "image", caption) => "```genui-media\n" + JSON.stringify({ path, label, kind, caption }) + "\n```";
let t;
try {
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	t = await openPage({ plugins: [plugin, TEST_MODEL_PROVIDER], as: owner, viewport: { ...PHONE, width: 360, height: 640 } }, context);
	const { browser: b, server, as } = t;
	const by = { kind: "person", person: as.person };
	const keep = (await server.host.registry(MachineConnections, context)).value;
	const { pi, session, folder, machine } = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const { workspace: session } = await makeWorkspace(things, SessionWorkspace, {
			workspace: pi, name: "Inline media fixture", by,
			input: { location: { kind: "folder", location: { machine, folder: server.home } } },
		}, ctx);
		const at = await reachMachine(things, keep, session, machine, ctx);
		assert.ok(at);
		return { pi, session, machine, folder: join(at.uploads, session) };
	}, context);
	await mkdir(folder, { recursive: true });
	const image = join(folder, "12345678-picture.png");
	const video = join(folder, "12345678-silent.webm");
	const elsewhere = join(server.home, "outside.png");
	const symlinkOut = join(folder, "12345678-out.png");
	await writeFile(image, png);
	await writeFile(elsewhere, png);
	await symlink(elsewhere, symlinkOut);
	await cp("tests/fixtures/silent-preview.webm", video);
	const provider = await testModelProvider(server, { workspace: pi, by: as, script: [[
		"An inline picture follows.", fence(image, "Test image", "image", caption),
		"An inline silent video follows.", fence(video, "Silent video", "video"),
		"Check a file outside the upload folder.", fence(elsewhere, "Outside scope"),
		"Check a link to that file.", fence(symlinkOut, "Link outside scope"),
		"```genui\n" + JSON.stringify({ kind: "decision", title: "Keep a standalone decision", questions: [{ id: "Q1", prompt: "Ready?", options: [{ label: "Yes" }, { label: "No" }] }] }) + "\n```",
	].join("\n\n"), "Received the reply."] }, context);
	const agent = await server.host.root(async ctx => {
		const gives = await ctx.get(Gives, { workspace: session, callerKey: callerKeyOf(by) });
		return Object.entries(await until(gives.answers, list => Object.values(list).some(row => row.kind === AgentKind.name), ctx)).find(([, row]) => row.kind === AgentKind.name)[0];
	}, context);
	const client = await server.client(as, context);
	await client.root(async ctx => {
		await withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
			.setModel({ conversation: "1", model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
		await withTicks(await ctx.get(AgentConversation, { session, conversation: "1" }), "send")
			.submit({ parts: ["Show the fixture."], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	}, context);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const wait = async (expr, probe) => {
		for (let i = 0; i < 130; i++) {
			if (probe ? await probe() : await b.evaluate(`Boolean(${expr})`)) return;
			await new Promise(resolve => setTimeout(resolve, 80));
		}
		throw new Error(`Timed out: ${expr}\n${(await b.text("body")).slice(-1700)}`);
	};
	const inline = '[data-genui-inline-setting="inline"]';
	async function showInlinePrompt() {
		let previous;
		const wheeled = new Set();
		await wait("The inline display prompt", async () => {
			const state = await b.evaluate(`(() => {
				const choice = document.querySelector(${JSON.stringify(inline + ' [data-inline-display-action="once"]')});
				const target = choice ?? document.querySelector('[data-genui-media]');
				const scroll = target?.closest('[data-transcript-scroller]');
				if (!scroll) return false;
				const view = scroll.getBoundingClientRect(), box = target.getBoundingClientRect();
				const x = view.left + view.width / 2, y = (Math.max(view.top, 0) + Math.min(view.bottom, innerHeight)) / 2;
				if (!scroll.contains(document.elementFromPoint(x, y))) return false;
				const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
				if (choice?.contains(hit) && !choice.disabled) return true;
				return { x, y, deltaY: box.top + Math.min(40, box.height / 2) - y, forChoice: !!choice };
			})()`);
			if (state === true) return true;
			if (state && !wheeled.has(state.forChoice) && JSON.stringify(state) === JSON.stringify(previous)) {
				const { forChoice, ...wheel } = state;
				await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...wheel });
				wheeled.add(forChoice);
			}
			previous = state;
			return false;
		});
	}
	await showInlinePrompt();
	assert.equal(await b.evaluate(`document.querySelectorAll(${JSON.stringify(inline)}).length`), 1);
	assert.ok(await b.evaluate(`!document.querySelector('[data-genui-media] :is(img,video)')`), "No media element before display consent");
	assert.ok(await b.evaluate(`!performance.getEntriesByType('resource').some(r => r.initiatorType === 'video' || (r.initiatorType === 'img' && r.name.includes('12345678-picture'))) `), "No original transfer or video metadata before consent");
	await b.click(`${inline} [data-inline-display-action="once"]`);
	await wait(`document.querySelector('[data-genui-media] img')?.naturalWidth > 0`);
	await b.reload();
	await showInlinePrompt();
	assert.ok(await b.evaluate(`!document.querySelector('[data-genui-media] :is(img,video)')`), "Once cannot replay on reload");
	const prefs = '[data-genui-inline-setting="preferences"]';
	const personalSettings = targetPath([pi, session], { kind: "workspace", workspace: session });
	await t.open(personalSettings + (personalSettings.includes("?") ? "&" : "?") + "modal=pi.chrome.me/inline-media");
	await wait(`document.querySelector(${JSON.stringify(prefs)})?.innerText.includes('For you in all chats and projects on this Pi')`);
	await b.click(`${prefs} [data-inline-display-action="allow"]`);
	await wait(`document.querySelector(${JSON.stringify(prefs)})?.innerText.includes('On for you across this Pi until')`);
	await t.open(personalSettings);
	await b.click("[data-coding-add]");
	await b.click('[data-coding-add-item$="media-access"]');
	await wait(`document.querySelector('[data-genui-inline-setting="media-access"]')?.innerText.includes('On for you across this Pi until')`);
	await t.open(personalSettings);
	const picture = `document.querySelector('[data-genui-media] img[alt="Test image"]')`;
	const movie = `document.querySelector('[data-genui-media] video')`;
	const figure = label => `[...document.querySelectorAll('[data-genui-media]')].find(el=>el.querySelector('figcaption').textContent===${JSON.stringify(label)})`;
	await wait(figure(caption));
	await b.evaluate(`${figure(caption)}.scrollIntoView({block:'center'})`);
	await wait(`${picture}?.naturalWidth > 0`);
	assert.ok(await b.evaluate(`${picture}.getBoundingClientRect().width <= innerWidth`));
	const payload = await b.evaluate(`fetch(${picture}.currentSrc).then(r=>r.arrayBuffer()).then(bytes=>Array.from(new Uint8Array(bytes)))`);
	assert.deepEqual(Buffer.from(payload), png);
	await b.size({ ...PHONE, width: 320, height: 640 });
	assert.ok(await b.evaluate(`(() => { const f = ${figure(caption)}; return f.scrollWidth <= f.clientWidth + 1 && f.clientWidth <= innerWidth; })()`));
	await b.evaluate(`${picture}.scrollIntoView({block:'center'})`);
	await b.screenshot("dist/inline-picture-phone.png");
	await b.evaluate(`${picture}.closest('button').click()`);
	await wait("document.querySelector('[role=dialog] img[data-image-viewer-picture], dialog[data-genui-review][open]')");
	assert.ok(await b.evaluate(`!!document.querySelector('[data-genui-picture] [data-image-viewer-picture]')`), "Expand opens Pi's native picture preview");
	assert.ok(await b.evaluate(`!document.querySelector('[data-genui-review] [data-review-action=attach]')`), "Expand is view-only even with a writable draft");
	assert.equal(await b.evaluate(`!!document.querySelector('[data-genui-picture] [data-open-file]')`), false, "No Files shortcut");
	await b.escape();
	await wait("!document.querySelector('[data-genui-picture]')");
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	await wait(figure("Silent video"));
	async function showVideo() {
		let wheel, previous;
		await wait("Visible and decoded inline video", async () => {
			const state = await b.evaluate(`(() => {
				const target = ${figure("Silent video")};
				const scroll = target?.closest('[data-transcript-scroller]');
				if (!scroll) return false;
				const view = scroll.getBoundingClientRect(), box = target.getBoundingClientRect();
				const top = Math.max(0, view.top), bottom = Math.min(innerHeight, view.bottom);
				const x = view.left + view.width / 2, y = (top + bottom) / 2;
				if (bottom <= top || !scroll.contains(document.elementFromPoint(x, y))) return false;
				if (box.bottom > top && box.top < bottom) return target.contains(${movie}) && ${movie}.videoWidth > 0;
				return { x, y, deltaY: box.top + box.height / 2 - y };
			})()`);
			if (state === true) return true;
			if (state && !wheel && JSON.stringify(state) === JSON.stringify(previous)) {
				await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...state });
				wheel = true;
			}
			previous = state;
			return false;
		});
	}
	await showVideo();
	assert.ok(await b.evaluate(`${movie}.controls && ${movie}.playsInline && !${movie}.autoplay && ${movie}.paused && ${movie}.currentTime === 0`));
	await b.evaluate(`${movie}.scrollIntoView({block:'center'})`);
	assert.ok(await b.evaluate(`(() => {
		const el = ${movie};
		const r = el.getBoundingClientRect();
		return el.contains(document.elementFromPoint(r.left + 25, r.bottom - 22));
	})()`), "Video controls can scroll clear of the phone composer");
	await b.screenshot("dist/inline-video-phone.png");
	await b.evaluate(`${movie}.muted=true; void ${movie}.play()`);
	await wait(`${movie}.currentTime > 0.1`);
	await b.evaluate(`${movie}.pause()`);
	assert.ok(await b.evaluate(`!${movie}.closest("figure").querySelector("button")`), "The video has only native playback controls");
	await checkPicture({ b, folder, image, png, picture, wait });
	await b.size({ ...PHONE, width: 320, height: 640 });
	for (const label of ["Outside scope", "Link outside scope"]) {
		const blocked = figure(label);
		await wait(`(${blocked}.scrollIntoView({block:'center'}), ${blocked}.innerText.includes('Inline preview unavailable.'))`);
		assert.ok(await b.evaluate(`!${blocked}.querySelector('img, video') && !${blocked}.innerText.includes('file viewer')`));
		assert.match(await b.evaluate(`${blocked}.querySelector('[role=status]').innerText`), /access/i);
	}
	const card = `document.querySelector('dialog[aria-label="Keep a standalone decision"]')`;
	await wait(`${card}?.innerText.includes('Send reply')`);
	assert.ok(await b.evaluate(`!${card}.querySelector('[aria-label="Round summary"]')`));
	assert.ok(!(await b.text("body")).includes("Received the reply."));
	await b.click("[data-composer-send]");
	await wait("document.body.innerText.includes('Received the reply.')");
	const sent = await b.text("body");
	assert.ok(sent.includes("Keep the title. Move this left."));
	await b.click("[data-coding-add]");
	await b.click('[data-coding-add-item$="gallery"]');
	const picker = '[aria-label="Example"]';
	const search = 'input[aria-label="Search examples"]';
	await b.click(picker);
	await b.type(search, "no match here");
	await wait(`document.body.innerText.includes('No matching examples')`);
	await b.settled('[aria-label="Choose an example"]');
	await b.screenshot("dist/gallery-no-results.png");
	await b.escape();
	await wait(`!document.querySelector('${search}')`);
	assert.ok(await b.evaluate(`document.body.innerText.includes('Monthly report')`));
	await b.click(picker);
	await b.type(search, "Connected answer");
	await b.enter();
	await wait(`document.body.innerText.includes('Lesson plans')`);
	assert.ok(await b.evaluate(`document.body.innerText.includes('Edit source (JSON)')`));
	await b.screenshot("dist/gallery-sidebar.png");
	assert.deepEqual(b.errors, []);
	console.log("Verified gallery search, dismissal and selection in the Pi session side pane.");
	console.log("Verified phone image, silent video playback without autoplay, upload scope, symlink refusal, and independent decision.");
} finally {
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
