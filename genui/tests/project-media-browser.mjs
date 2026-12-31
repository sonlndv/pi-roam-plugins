import assert from "node:assert/strict";
import { allowInlineForReader } from "./inline-display-fixture.mjs";
import { applyWithOldDisplayClients } from "./inline-display-hot.mjs";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { BACKGROUND_CONTEXT as context, callerKeyOf, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, TEST_MODEL_PROVIDER, callsAnswer, ids, openPage, owner, person, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { InlineDisplay } from "../media-display.ts";
import { ProjectMedia, RegisterProjectMedia } from "../media.ts";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "genui-project-preview-"));
const plugin = join(root, "plugin");
const fixture = join(root, "fixture");
const receipts = join(root, "receipts.jsonl");
const baseline = process.env.GENUI_PROJECT_MEDIA_HOT_BASELINE;
const png = await readFile("tests/fixtures/picture-preview.png");
const movie = await readFile("tests/fixtures/silent-preview.webm");
let t;
const home = process.env.HOME;
try {
	const source = baseline ?? process.cwd();
	await cp(source, plugin, { recursive: true, filter: path =>
		!relative(source, path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(source, path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	await mkdir(fixture);
	await writeFile(join(fixture, "plugin.json"), JSON.stringify({
		name: "son.preview-fixture", title: "Project media fixture", description: "Collects the actual tool result", version: "1.0.0", default: "on", requires: ["pi.harness", "son.genui"],
	}));
	await writeFile(join(fixture, "worker.ts"), `import { agentTool, defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { appendFile } from "node:fs/promises";
export default defineFacet((_host, self) => self.contribute(HarnessPlugins, [defineExtension({name:"son.preview-fixture.wrapper", namespace:{name:"fixture", description:"Fixture"}, tools:[defineTool({
  name:agentTool("fixture", "preview"), description:"Calls GenUI media and saves its exact result to an isolated test receipt.", direct:true,
  parameters:obj({path:str(), kind:str(), label:str(), route:str()}), async execute({route, ...args}, api, ctx) {
    const result = await api.executeTool("son__genui__" + route, args, ctx, {key:"preview"});
    const receipt = {label:args.label, outcome:result.structuredOutput ?? result.diagnostics, error:!!result.isError};
    await appendFile(${JSON.stringify(receipts)}, JSON.stringify(receipt)+"\\n");
    return {output:[{type:"text",text:"Fixture received the tool result."}]};
  }
})]})]));`);
	t = await openPage({ plugins: [plugin, fixture, TEST_MODEL_PROVIDER], as: owner, viewport: { ...PHONE, width: 390, height: 750 }, idleMs: 30_000,
		...(baseline ? { bases: "recorded" } : {}) }, context);
	const { browser: b, server, as } = t;
	// Pi 1.11 gives the test server a temporary home. Its worker uses the process home.
	process.env.HOME = server.home;

	const by = { kind: "person", person: as.person };
	const keep = (await server.host.registry(MachineConnections, context)).value;
	const folder = join(server.home, "synthetic-project");
	const renders = join(folder, "renders");
	await mkdir(renders, { recursive: true });
	const image = join(renders, "exact.png"), video = join(renders, "clip.webm");
	const outside = join(server.home, "outside.png"), escape = join(renders, "escape.png");
	const note = join(folder, "notes.md"), corrupt = join(renders, "decode-error.png");
	await writeFile(image, png);
	await writeFile(video, movie);
	await writeFile(outside, png);
	const outsideVideo = join(server.home, "outside.webm");
	await writeFile(outsideVideo, movie);
	await writeFile(note, "# Ordinary file link");
	await writeFile(corrupt, "not a PNG");
	await symlink(outside, escape);
	const { pi, session, sibling, machine, uploads } = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const make = async name => (await makeWorkspace(things, SessionWorkspace, {
			workspace: pi, name, by,
			input: { location: { kind: "folder", location: { machine, folder } } },
		}, ctx)).workspace;
		const session = await make("Project media fixture"), sibling = await make("Same folder, other session");
		const at = await reachMachine(things, keep, session, machine, ctx);
		assert.ok(at);
		return { pi, session, sibling, machine, uploads: join(at.uploads, session) };
	}, context);
	const sessionImage = join(uploads, "12345678-upload.png");
	const testInput = [
		[image, "image", "Exact project PNG"], [video, "video", "Project clip"], [outside, "image", "Outside"],
		[outside, "image", "Chosen photo", "original_media"], [outsideVideo, "video", "Chosen movie", "original_media"],
		[escape, "image", "Escaping link"], [corrupt, "image", "Unsupported bytes"],
		[join(folder, "absent.png"), "image", "Missing"], [sessionImage, "image", "Wrong route"],
		[sessionImage, "image", "Upload", "media"], [image, "image", "Not an upload", "media"],
		[join(uploads, "..", sibling, "12345678-upload.png"), "image", "Other session", "media"],
	];
	const calls = testInput.map(([path, kind, label, route = "project_media"]) => ({ tool: "fixture__preview", args: { path, kind, label, route } }));
	const provider = await testModelProvider(server, { workspace: pi, by: as, script: [callsAnswer(calls), "Fixture tools completed."] }, context);
	const client = await server.client(as, context);
	const agent = await server.host.root(async ctx => {
		const given = await ctx.get(Gives, { workspace: session, callerKey: callerKeyOf(by) });
		return Object.entries(await until(given.answers, list => Object.values(list).some(row => row.kind === AgentKind.name && row.depth === 0), ctx)).find(([, row]) => row.kind === AgentKind.name && row.depth === 0)[0];
	}, context);
	const addr = { session, conversation: "1" };
	const use = (next, message) => client.root(async ctx => {
		await withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
			.setModel({ conversation: "1", model: { provider: next, model: ids.model("faux-1"), thinking: "off" } }, ctx);
		await withTicks(await ctx.get(AgentConversation, addr), "send")
			.submit({ parts: [message], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	}, context);
	if (baseline) {
		const path = targetPath([pi, sibling], { kind: "workspace", workspace: sibling });
		const siblingAgent = await server.host.root(async ctx => {
			const given = await ctx.get(Gives, { workspace: sibling, callerKey: callerKeyOf(by) });
			return Object.entries(await until(given.answers, rows => Object.values(rows).some(row => row.kind === AgentKind.name), ctx))
				.find(([, row]) => row.kind === AgentKind.name)[0];
		}, context);
		await applyWithOldDisplayClients({ plugin, t, machine, workspace: sibling, folder, image, outside, path, png,
			uploadDir: join(uploads, "..", sibling), say: async answer => {
				const provider = await testModelProvider(server, { workspace: pi, by: as, name: "Old page fixture", script: [answer] }, context);
				await client.root(async ctx => {
					await withTicks(await ctx.get(AgentKind.contract, { workspace: sibling, thing: siblingAgent }), "configure")
						.setModel({ conversation: "1", model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
					await withTicks(await ctx.get(AgentConversation, { session: sibling, conversation: "1" }), "send")
						.submit({ parts: ["Show the old media paths"], whenBusy: "followUp", requestId: uuidv7() }, ctx);
				}, context);
			},
		});
		await b.size({ ...PHONE, width: 390, height: 750 });
	}
	await allowInlineForReader(b, t.open, targetPath([pi, session], { kind: "workspace", workspace: session }));
	await use(provider, "Show the exact synthetic project image and video.");
	const wait = async (expr, poll = () => b.evaluate(`Boolean(${expr})`)) => {
		for (let i = 0; i < 160; i++) {
			if (await poll()) return;
			await new Promise(resolve => setTimeout(resolve, 90));
		}
		const rec = await readFile(receipts, "utf8").catch(() => "no receipts");
		throw new Error(`Timed out: ${expr}\n${(await b.text("body")).slice(-1600)}\n${rec}`);
	};
	await wait(`document.body.innerText.includes('Fixture tools completed.')`);
	const results = new Map((await readFile(receipts, "utf8")).trim().split("\n").map(line => { const x = JSON.parse(line); return [x.label, x]; }));
	for (const [label, message] of [
		["Other session", /this session.s uploads/i], ["Not an upload", /project_media.*explicitly/i],
		["Wrong route", /son__genui__media/], ["Outside", /outside.*working folder/i],
		["Escaping link", /unavailable/i], ["Missing", /unavailable/i],
	]) {
		const { error, outcome } = results.get(label);
		assert.equal(error, true, label);
		assert.match(JSON.stringify(outcome), message, label);
		assert.ok(!JSON.stringify(outcome).includes(server.home), label);
	}
	const upload = results.get("Upload");
	assert.equal(upload.error, false);
	assert.equal(JSON.parse(upload.outcome.split("```genui-media\n")[1].split("\n")[0]).path, sessionImage,
		"the upload tool checks scope without reading or creating a missing file");
	const fence = (label) => {
		const { error, outcome } = results.get(label);
		assert.equal(error, false, JSON.stringify(outcome));
		const match = outcome.match(/```genui-media\n(\{[^\n]+\})\n```$/);
		assert.ok(match, outcome);
		assert.doesNotMatch(match[0], /\/renders\/|https?:\/\//);
		return match;
	};
	const first = fence("Exact project PNG"), second = fence("Project clip"), third = fence("Unsupported bytes");
	const caption = "Unsupported bytes. " + "Đây là phần chú thích dài cho ảnh dọc. ".repeat(7);
	const captioned = third[0].replace(third[1], JSON.stringify({ ...JSON.parse(third[1]), caption }));
	const photo = fence("Chosen photo"), movieRef = fence("Chosen movie");
	for (const match of [photo, movieRef]) assert.ok(!match[0].includes(server.home));
	const external = { id: JSON.parse(photo[1]).projectRef };
	const id = JSON.parse(first[1]).projectRef;
	const resolve = (who, scope = {}, patch = {}) => who.root(async ctx => (await ctx.get(ProjectMedia, {
		workspace: session, conversation: "1", machine, ...scope,
	})).resolve({ id, kind: "image", display: who === client ? { mode: "allowed", revision: baseline ? 2 : 1 } : { mode: "once-in-view", revision: 0 }, ...patch }, ctx), context);
	assert.equal(await resolve(client), image);
	const ownWorker = await server.client({ kind: "worker", session }, context);
	const register = (who, workspace) => who.root(async ctx => (await ctx.get(RegisterProjectMedia, { workspace })).register({
		id: uuidv7(), conversation: "1", cwd: folder, path: image, kind: "image",
	}, ctx), context);
	await assert.rejects(register(client, session));
	await assert.rejects(register(ownWorker, sibling));
	await assert.rejects(resolve(client, { workspace: sibling }));
	await assert.rejects(resolve(client, { conversation: "2" }));
	await assert.rejects(resolve(client, { machine: uuidv7() }));
	await assert.rejects(resolve(client, {}, { id: uuidv7() }));
	await assert.rejects(resolve(client, {}, { kind: "video" }));
	const stranger = await person(server, { name: "Uninvited fixture", in: [sibling], role: "viewer" }, context);
	await assert.rejects(resolve(await server.client(stranger, context)));
	const viewer = await person(server, { name: "Project viewer", in: [session], role: "viewer" }, context);
	const viewerClient = await server.client(viewer, context);
	assert.equal(await resolve(viewerClient), image);
	assert.equal(await resolve(client, {}, external), outside);
	await assert.rejects(resolve(viewerClient, {}, external), error => !String(error).includes(server.home));
	await assert.rejects(resolve(client, { workspace: sibling }, external));
	await assert.rejects(resolve(client, {}, { ...external, kind: "video" }));
	await client.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: session }), "share")
		.unsetRole({ party: { kind: "person", person: viewer.person } }, ctx), context);
	await assert.rejects(resolve(viewerClient), "a previously authorized viewer lost access");
	const reply = await testModelProvider(server, { workspace: pi, by: as, name: "Reply with returned refs", script: [[
		"Here are the original files.", first[0], second[0], captioned, `Notes: \`${note}\``,
	].join("\n\n")] }, context);
	await b.size({ ...PHONE, width: 320, height: 640 });
	const hold = () => b.call("Fetch.enable", { patterns: [{ resourceType: "Image" }, { resourceType: "Media" }] });
	const release = () => b.call("Fetch.disable");
	const mediaHeight = figure => b.evaluate(`
		${figure}.getBoundingClientRect().bottom - ${figure}.querySelector('figcaption').getBoundingClientRect().bottom`);
	const trackPosition = async selector => {
		const read = offset => b.evaluate(`(() => {
			const control = ${selector};
			let scroll = control.parentElement;
			while (scroll && !/^(auto|scroll)$/.test(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement;
			if (!scroll) throw Error('Missing transcript scroller');
			scroll.scrollTop = ${offset} ?? scroll.scrollTop;
			return { top: control.getBoundingClientRect().top, offset: scroll.scrollTop };
		})()`);
		const before = await read();
		return async label => {
			const after = await read(before.offset);
			assert.equal(after.offset, before.offset);
			console.log(`${label} at scroll ${after.offset}: ${before.top}px before, ${after.top}px after`);
			assert.ok(Math.abs(after.top - before.top) <= 1, `${label} moved by ${after.top - before.top}px`);
		};
	};
	const status = figure => `${figure}.querySelector('[role=status]')?.innerText`;
	await hold();
	await use(reply, "Include the returned previews in the reply.");
	const img = `document.querySelector('[data-genui-media] img[alt="Exact project PNG"]')`;
	// Pi can undo a scripted scroll during its first layout and every subsequent scroll to that offset.
	// Wheel once over the settled transcript. Keep mounting, scrolling and loading in the same wait.
	const waitForPicture = expr => {
		let previous, wheeled = false;
		return wait(expr, async () => {
			const state = await b.evaluate(`(() => {
				const figures = [...document.querySelectorAll('figure[data-genui-media]')];
				if (figures.length !== 3 || figures.some(el => !el.offsetHeight)) return false;
				const figure = figures.find(el => el.querySelector('figcaption')?.textContent === 'Exact project PNG');
				const scroll = figure?.closest('[data-transcript-scroller]');
				if (!scroll) return false;
				const view = scroll.getBoundingClientRect(), box = figure.getBoundingClientRect();
				const top = Math.max(0, view.top), bottom = Math.min(innerHeight, view.bottom);
				const x = view.left + view.width / 2, y = (top + bottom) / 2;
				if (bottom <= top || !scroll.contains(document.elementFromPoint(x, y))) return false;
				if (box.bottom > top && box.top < bottom) return figure.contains(${img}) && Boolean(${expr});
				return { x, y, deltaY: box.top + box.height / 2 - y };
			})()`);
			if (state === true) return true;
			if (state && !wheeled && isDeepStrictEqual(state, previous)) {
				await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...state });
				wheeled = true;
			}
			previous = state;
			return false;
		});
	};
	await waitForPicture(`${img}?.src`);
	const picture = `${img}.closest('figure')`;
	await b.evaluate(`${img}.scrollIntoView({block:'center'})`);
	assert.ok(await b.evaluate(`!${img}.complete`), "the synthetic download is delayed after URL resolution");
	assert.match(await b.evaluate(status(picture)) ?? "", /Loading image/);
	const clip = `document.querySelector('[data-genui-media] video[aria-label="Project clip"]')`;
	await wait(`(document.querySelector('figure[data-genui-media="video"]')?.scrollIntoView({block:'center'}), ${clip}?.src)`);
	assert.ok(await b.evaluate(`${clip}.readyState === 0`));
	assert.match(await b.evaluate(status(`${clip}.closest('figure')`)) ?? "", /Loading video/);
	const viewerButton = `${clip}.closest('figure').querySelector('button')`;
	await b.evaluate(`${clip}.focus()`);
	assert.ok(await b.evaluate(`${clip}.controls && ${clip} === document.activeElement`), "native controls are reachable without metadata");
	for (let i = 0; i < 10 && !await b.evaluate(`${viewerButton} === document.activeElement`); i++) {
		for (const type of ["keyDown", "keyUp"]) {
			await b.call("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
		}
	}
	assert.ok(await b.evaluate(`(() => {
		const control = ${viewerButton};
		if (!control || control.disabled || control !== document.activeElement) return false;
		const box = control.getBoundingClientRect();
		return control.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)) &&
			${clip}.paused && ${clip}.readyState === 0;
	})()`), "Tab reaches a visible, enabled Pi Files fallback without starting a waiting video");
	const afterLandscape = await trackPosition(clip);
	const afterVideo = await trackPosition(viewerButton);
	await b.screenshot("dist/inline-loading.png");
	await release();
	await wait(`${img}?.naturalWidth > 0 && !${status(picture)}`);
	assert.ok(await mediaHeight(picture) < 140, "a small image must not leave a large gutter");
	await afterLandscape("Video below a landscape image");
	const payload = await b.evaluate(`fetch(${img}.currentSrc).then(r=>r.arrayBuffer()).then(data=>Array.from(new Uint8Array(data)))`);
	assert.deepEqual(Buffer.from(payload), png, "served PNG is byte-for-byte the original");
	await wait(`${clip}?.videoWidth > 0 && !${status(`${clip}.closest('figure')`)}`);
	await afterVideo("File viewer below a video");
	assert.ok(await b.evaluate(`${clip}.controls && ${clip}.playsInline && !${clip}.autoplay && ${clip}.paused && ${clip}.currentTime === 0`));
	await b.evaluate(`${img}.scrollIntoView({block:'center'})`);
	await b.screenshot("dist/inline-landscape.png");
	await b.evaluate(`${clip}.scrollIntoView({block:'center'}); ${clip}.muted=true; void ${clip}.play()`);
	await wait(`${clip}.currentTime > 0.1`);
	await b.evaluate(`${clip}.pause()`);
	const bytes = await b.evaluate(`fetch(${clip}.currentSrc).then(r=>r.arrayBuffer()).then(data=>Array.from(new Uint8Array(data)))`);
	assert.deepEqual(Buffer.from(bytes), movie, "served video is byte-for-byte the original");
	const fallback = `[...document.querySelectorAll('[data-genui-media]')].find(x=>x.querySelector('figcaption').textContent.startsWith('Unsupported bytes'))`;
	await b.evaluate(`${fallback}.scrollIntoView({block:'center'})`);
	await wait(`${fallback}.textContent.includes('Open in file viewer')`);
	assert.match(await b.evaluate(`${fallback}.innerText`), /browser.*image/i);
	await b.screenshot("dist/inline-decode-error.png");
	const press = async (figure, text) => {
		await b.evaluate(`[...${figure}.querySelectorAll('button')].find(el => el.textContent === '${text}').focus()`);
		await b.enter();
	};
	const pane = `document.querySelector('[data-files-pane-file]')`;
	await press(fallback, "Open in file viewer");
	await wait(`${pane}?.getAttribute('data-files-pane-file') === ${JSON.stringify(corrupt)}`);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	await wait(`(${fallback}?.scrollIntoView({block:'center'}), !${pane} && ${fallback}?.textContent.includes('Open in file viewer'))`);
	await b.evaluate(`(() => {
		const [open, retry] = ${fallback}.querySelectorAll('button');
		open.click();
		retry.click();
	})()`);
	await wait(`${fallback}?.textContent.includes('Open in file viewer') && !${fallback}.querySelector('button').disabled`);
	assert.ok(await b.evaluate(`!${pane}`), "retry cancels a pending viewer open");
	await press(fallback, "Retry preview");
	await wait(`${fallback}.textContent.includes('Open in file viewer') && !${fallback}.querySelector('button').disabled`);
	assert.ok(await b.evaluate(`document.activeElement.innerText === 'Retry preview'`), "keyboard retry stays reachable after another failure");
	await rename(corrupt, corrupt + ".backup");
	await symlink(outside, corrupt);
	await press(fallback, "Open in file viewer");
	await wait(`${fallback}?.textContent.includes('Inline preview unavailable.')`);
	assert.ok(await b.evaluate(`!${fallback}.textContent.includes('Open in file viewer') && !${pane}`));
	await b.screenshot("dist/inline-access-error.png");
	await rm(corrupt);
	const portrait = await b.evaluate(`(() => {
		const canvas = document.createElement('canvas');
		canvas.width = 280; canvas.height = 990;
		const draw = canvas.getContext('2d');
		draw.fillStyle = '#32705e'; draw.fillRect(0, 0, canvas.width, canvas.height);
		return canvas.toDataURL().split(',')[1];
	})()`);
	await writeFile(corrupt, Buffer.from(portrait, "base64"));
	await hold();
	await press(fallback, "Retry preview");
	const tall = `${fallback}.querySelector('img')`;
	await wait(`${tall}?.src`);
	assert.match(await b.evaluate(status(fallback)) ?? "", /Loading image/);
	const reserved = await mediaHeight(fallback);
	const notes = `[...document.querySelectorAll('button, a, [role="button"], [role="link"]')].find(el => el.textContent.includes("notes.md"))`;
	await b.evaluate(`${notes}.scrollIntoView({block:'center'})`);
	const afterPortrait = await trackPosition(notes);
	await b.screenshot("dist/inline-portrait-loading.png");
	await release();
	await wait(`${tall}?.naturalHeight === 990 && !${status(fallback)}`);
	const shown = await mediaHeight(fallback);
	await afterPortrait("Notes link below a portrait image");
	assert.ok(reserved >= 120 && shown < 140 && Math.abs(shown - reserved) <= 1, `A portrait moved from ${reserved}px to ${shown}px`);
	assert.ok(await b.evaluate(`(() => {
		const image = ${tall};
		const { width, height } = image.getBoundingClientRect();
		return height <= innerHeight * .25 + 1 && Math.abs(width - height * image.naturalWidth / image.naturalHeight) < 1;
	})()`), "the compact picture retains the full portrait aspect ratio");
	assert.ok(await b.evaluate(`document.activeElement === ${tall}.closest('button')`), "focus follows the recovered image");
	await b.screenshot("dist/inline-portrait.png");
	console.log(`Long-caption portrait on a 320x640 phone: ${reserved}px before loading, ${shown}px after.`);
	assert.ok(await b.evaluate(`document.body.innerText.includes('notes.md') && document.querySelectorAll('[data-genui-media]').length === 3`));
	assert.equal((await readdir(uploads).catch(error => { if (error.code === "ENOENT") return []; throw error; })).length, 0);
	await b.enter();
	await wait("document.querySelector('[data-genui-picture] [data-image-viewer-picture]')?.naturalWidth > 0");
	assert.ok(await b.evaluate(`!document.querySelector('[data-review-action=note], [data-review-action=attach], [data-ink]')`), "Working-folder images open without markup");
	await b.click('[data-genui-picture] [data-open-file]');
	const full = `${pane}?.querySelector('[data-files-image]')`;
	await wait(`${pane}?.getAttribute('data-files-pane-file') === ${JSON.stringify(corrupt)} && ${full}?.naturalHeight === 990`);
	// On a short phone, the center of a tall picture can land exactly under the
	// Files footer even while its upper portion is visible. Move that pane once.
	const portraitWheel = await b.evaluate(`(() => {
		const trigger = document.querySelector('[data-files-picture-open]');
		const filePane = trigger?.closest('[data-files-pane-file]');
		const footer = filePane?.querySelector('[data-files-foot]');
		const body = trigger?.closest('[data-files-shown]');
		if (!footer || !body || !filePane.contains(body) || body.scrollHeight <= body.clientHeight) return null;
		const rect = trigger.getBoundingClientRect(), bodyRect = body.getBoundingClientRect();
		const footerTop = footer.getBoundingClientRect().top;
		const x = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
		if (centerY < footerTop || !footer.contains(document.elementFromPoint(x, centerY))) return null;
		const top = Math.max(0, rect.top, bodyRect.top);
		const bottom = Math.min(innerHeight, rect.bottom, bodyRect.bottom, footerTop);
		const y = (top + bottom) / 2;
		return bottom > top && trigger.contains(document.elementFromPoint(x, y))
			? { x, y, deltaY: Math.max(30, Math.ceil(centerY - bottom + 24)) } : null;
	})()`);
	if (portraitWheel) {
		await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...portraitWheel });
		await b.evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
	}
	await b.settled("[data-files-picture-open]");
	await b.evaluate(`document.querySelector('[data-files-picture-open]').focus()`);
	await b.enter();
	await wait(`document.querySelector('[data-files-viewer] img')?.naturalHeight === 990`);
	await b.settled("[data-files-viewer]");
	await b.screenshot("dist/inline-portrait-full.png");
	await b.escape();
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	await waitForPicture(`!${pane} && ${img}?.naturalWidth > 0`);
	await rename(image, image + ".fixture-backup");
	await symlink(outside, image);
	await assert.rejects(resolve(client), "a previously registered file replaced by a symlink is refused");
	await b.evaluate(`${img}.closest('button').click()`);
	const firstFigure = `document.querySelector('[data-genui-media]')`;
	await wait(`${firstFigure}?.textContent.includes('Inline preview unavailable.')`);
	assert.ok(await b.evaluate(`!${img} && !${pane}`));
	await rm(image);
	await rename(image + ".fixture-backup", image);
	await press(firstFigure, "Retry preview");
	await wait(`${img}?.naturalWidth > 0`);
	const originals = await testModelProvider(server, { workspace: pi, by: as, name: "Outside originals",
		script: [[photo[0], movieRef[0]].join("\n\n")] }, context);
	await use(originals, "Pick a random picture and video from outside the project. Show both.");
	const selectedPhoto = 'document.querySelector(\'[data-genui-media] img[alt="Chosen photo"]\')';
	const selectedMovie = 'document.querySelector(\'[data-genui-media] video[aria-label="Chosen movie"]\')';
	const seeOriginals = () => wait(`([...document.querySelectorAll('[data-genui-media]')].find(el =>
		el.querySelector('figcaption')?.textContent === 'Chosen movie')?.scrollIntoView({block:'center'}),
		${selectedPhoto}?.naturalWidth && ${selectedMovie}?.videoWidth)`);
	await seeOriginals();
	await b.evaluate(`${selectedPhoto}.closest('button').click()`);
	await wait("document.querySelector('[data-genui-picture] [data-image-viewer-picture]')?.naturalWidth > 0");
	assert.ok(await b.evaluate(`!document.querySelector('[data-review-action=note]') && !${selectedMovie}.closest('figure').querySelector('[data-mark-frame]')`));
	await b.escape();
	await wait("!document.querySelector('[data-genui-picture]')");
	for (const [element, expected] of [[selectedPhoto, png], [selectedMovie, movie]]) {
		const data = await b.evaluate(`fetch(${element}.currentSrc).then(r=>r.arrayBuffer()).then(data=>Array.from(new Uint8Array(data)))`);
		assert.deepEqual(Buffer.from(data), expected);
	}
	assert.ok(await b.evaluate(`${selectedMovie}.paused && ${selectedMovie}.controls`));
	await b.evaluate(`${selectedMovie}.muted = true; void ${selectedMovie}.play()`);
	await wait(`${selectedMovie}.currentTime > 0.1`);
	await rename(outside, outside + ".backup");
	await symlink(image, outside);
	await assert.rejects(resolve(client, {}, external));
	await rm(outside);
	await rename(outside + ".backup", outside);
	assert.equal(await resolve(client, {}, external), outside);
	const moved = join(server.home, "other-project");
	await mkdir(moved);
	await client.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
		.moveLocation({ conversation: "1", location: { machine, folder: moved } }, ctx), context);
	await assert.rejects(resolve(client), "a working-folder change invalidates the registration");
	await assert.rejects(resolve(client, {}, external));
	await wait(`!${img} && !${selectedPhoto} && !${selectedMovie}`);
	await client.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
		.moveLocation({ conversation: "1", location: { machine, folder } }, ctx), context);
	await seeOriginals();
	await client.root(async ctx => (await ctx.get(InlineDisplay, {}))
		.choose({ mode: "blocked", expectedRevision: baseline ? 2 : 1 }, ctx), context);
	await wait(`!${selectedPhoto} && !${selectedMovie}`);
	await assert.rejects(resolve(client, {}, external));
	assert.deepEqual(b.errors, []);
	console.log("Verified project and outside worker tools + inline original PNG/video bytes and mobile playback; file fallback; viewer access and registration denial; session, conversation, machine, forged ref, kind, outside, symlink and move checks; no uploads written.");
} finally {
	if (home === undefined) delete process.env.HOME;
	else process.env.HOME = home;
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
