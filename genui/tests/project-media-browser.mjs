import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { BACKGROUND_CONTEXT as context, callerKeyOf, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, TEST_MODEL_PROVIDER, callsAnswer, ids, openPage, owner, person, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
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
  parameters:obj({path:str(), kind:str(), label:str()}), async execute(args, api, ctx) {
    const result = await api.executeTool("son__genui__project_media", args, ctx, {key:"preview"});
    const receipt = {label:args.label, outcome:result.structuredOutput ?? result.output, error:!!result.isError};
    await appendFile(${JSON.stringify(receipts)}, JSON.stringify(receipt)+"\\n");
    return {output:[{type:"text",text:"Fixture received the tool result."}]};
  }
})]})]));`);
	t = await openPage({ plugins: [plugin, fixture, TEST_MODEL_PROVIDER], as: owner, viewport: { ...PHONE, width: 390, height: 750 }, idleMs: 30_000 }, context);
	const { browser: b, server, as } = t;
	if (baseline) {
		// Run the same fixture on the exact runtime delta, after a disposable hot apply.
		for (const file of ["media-view.tsx", "media.ts", "project-media-server.ts", "server.ts", "worker.ts"])
			await cp(file, join(plugin, file));
		const applied = await server.apply(context);
		assert.deepEqual(applied.restartNeeded, []);
		await b.reload();
		console.log("Applied project-media runtime files to a disposable Pi without restart.");
	}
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
	const testInput = [[image, "image", "Exact project PNG"], [video, "video", "Project clip"], [outside, "image", "Outside"], [escape, "image", "Escaping link"], [corrupt, "image", "Unsupported bytes"]];
	const provider = await testModelProvider(server, { workspace: pi, by: as, script: [callsAnswer(testInput.map(([path, kind, label]) => ({ tool: "fixture__preview", args: { path, kind, label } }))), "Fixture tools completed."] }, context);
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
	await use(provider, "Show the exact synthetic project image and video.");
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const wait = async (expr) => {
		for (let i = 0; i < 160; i++) {
			if (await b.evaluate(`Boolean(${expr})`)) return;
			await new Promise(resolve => setTimeout(resolve, 90));
		}
		const rec = await readFile(receipts, "utf8").catch(() => "no receipts");
		throw new Error(`Timed out: ${expr}\n${(await b.text("body")).slice(-1600)}\n${rec}`);
	};
	await wait(`document.body.innerText.includes('Fixture tools completed.')`);
	const results = new Map((await readFile(receipts, "utf8")).trim().split("\n").map(line => { const x = JSON.parse(line); return [x.label, x]; }));
	for (const label of ["Outside", "Escaping link"]) assert.equal(results.get(label).error, true);
	const fence = (label) => {
		const { error, outcome } = results.get(label);
		assert.equal(error, false, JSON.stringify(outcome));
		const match = outcome.match(/```genui-media\n(\{[^\n]+\})\n```$/);
		assert.ok(match, outcome);
		assert.doesNotMatch(match[0], /\/renders\/|https?:\/\//);
		return match;
	};
	const first = fence("Exact project PNG"), second = fence("Project clip"), third = fence("Unsupported bytes");
	const id = JSON.parse(first[1]).projectRef;
	const resolve = (who, scope = {}, patch = {}) => who.root(async ctx => (await ctx.get(ProjectMedia, {
		workspace: session, conversation: "1", machine, ...scope,
	})).resolve({ id, kind: "image", ...patch }, ctx), context);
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
	assert.equal(await resolve(await server.client(viewer, context)), image);
	const reply = await testModelProvider(server, { workspace: pi, by: as, name: "Reply with returned refs", script: [[
		"Here are the original files.", first[0], second[0], third[0], `Notes: \`${note}\``,
	].join("\n\n")] }, context);
	await use(reply, "Include the returned previews in the reply.");
	const img = `document.querySelector('[data-genui-media] img[alt="Exact project PNG"]')`;
	await wait(`${img}?.naturalWidth > 0`);
	const payload = await b.evaluate(`fetch(${img}.currentSrc).then(r=>r.arrayBuffer()).then(data=>Array.from(new Uint8Array(data)))`);
	assert.deepEqual(Buffer.from(payload), png, "served PNG is byte-for-byte the original");
	const clip = `document.querySelector('[data-genui-media] video[aria-label="Project clip"]')`;
	await wait(`${clip}?.videoWidth > 0`);
	assert.ok(await b.evaluate(`${clip}.controls && ${clip}.playsInline && !${clip}.autoplay && ${clip}.paused`));
	await b.evaluate(`${clip}.scrollIntoView({block:'center'}); ${clip}.muted=true; void ${clip}.play()`);
	await wait(`${clip}.currentTime > 0.1`);
	await b.evaluate(`${clip}.pause()`);
	const bytes = await b.evaluate(`fetch(${clip}.currentSrc).then(r=>r.arrayBuffer()).then(data=>Array.from(new Uint8Array(data)))`);
	assert.deepEqual(Buffer.from(bytes), movie, "served video is byte-for-byte the original");
	const fallback = `[...document.querySelectorAll('[data-genui-media]')].find(x=>x.querySelector('figcaption').textContent==='Unsupported bytes')`;
	await b.evaluate(`${fallback}.scrollIntoView({block:'center'})`);
	await wait(`${fallback}.textContent.includes('Open in file viewer') && ${fallback}.textContent.includes('Inline preview unavailable.')`);
	assert.ok(await b.evaluate(`document.body.innerText.includes('notes.md') && document.querySelectorAll('[data-genui-media]').length === 3`));
	assert.equal((await readdir(uploads).catch(error => { if (error.code === "ENOENT") return []; throw error; })).length, 0);
	await rename(image, image + ".fixture-backup");
	await symlink(outside, image);
	await assert.rejects(resolve(client), "a previously registered file replaced by a symlink is refused");
	await rm(image);
	await rename(image + ".fixture-backup", image);
	const moved = join(server.home, "other-project");
	await mkdir(moved);
	await client.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
		.moveLocation({ conversation: "1", location: { machine, folder: moved } }, ctx), context);
	await assert.rejects(resolve(client), "a working-folder change invalidates the registration");
	await wait(`!${img}`);
	console.log("Verified actual worker tool + inline original PNG/video bytes and mobile playback; file fallback; viewer access and registration denial; session, conversation, machine, forged ref, kind, outside, symlink and move checks; no uploads written.");
} finally {
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
