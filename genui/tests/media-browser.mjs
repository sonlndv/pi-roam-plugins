import assert from "node:assert/strict";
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
const png = await readFile("tests/fixtures/picture-preview.png");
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
		fence(elsewhere, "Outside scope"), fence(symlinkOut, "Link outside scope"),
		"```genui\n" + JSON.stringify({ kind: "decision", title: "Keep a standalone decision", questions: [{ id: "Q1", prompt: "Ready?", options: [{ label: "Yes" }, { label: "No" }] }] }) + "\n```",
	].join("\n\n")] }, context);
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
	const wait = async expr => {
		for (let i = 0; i < 130; i++) {
			if (await b.evaluate(`Boolean(${expr})`)) return;
			await new Promise(resolve => setTimeout(resolve, 80));
		}
		throw new Error(`Timed out: ${expr}\n${(await b.text("body")).slice(-1700)}`);
	};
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
	await b.click('button[aria-label="Open Test image in file viewer"]');
	await wait(`document.querySelector('[data-files-picture-open]')`);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	await wait(figure("Silent video"));
	await wait(`(${figure("Silent video")}.scrollIntoView({block:'center'}), ${movie}?.videoWidth > 0)`);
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
	for (const label of ["Outside scope", "Link outside scope"]) {
		const blocked = figure(label);
		await b.evaluate(`${blocked}.scrollIntoView({block:'center'})`);
		await wait(`${blocked}.innerText.includes('Inline preview unavailable.')`);
		assert.ok(await b.evaluate(`!${blocked}.querySelector('img, video') && !${blocked}.innerText.includes('file viewer')`));
		assert.match(await b.evaluate(`${blocked}.querySelector('[role=status]').innerText`), /access/i);
	}
	const card = `document.querySelector('dialog[aria-label="Keep a standalone decision"]')`;
	await wait(`${card}?.innerText.includes('Send reply')`);
	assert.ok(await b.evaluate(`!${card}.querySelector('[aria-label="Round summary"]')`));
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
	console.log("Verified phone image, Pi file viewer, silent video playback without autoplay, upload scope, symlink refusal, and independent decision.");
} finally {
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
