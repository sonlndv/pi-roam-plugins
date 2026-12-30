import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, makeWorkspace, OneThing, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, Browser, callsAnswer, DESKTOP, ids, openPage, owner, person, targetPath, testModelProvider, TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";
import { LiveEdit, LiveState } from "../live-state.ts";
import { PermissionStore } from "../media-permission-store.ts";
import { PrivateState } from "../v2/storage.ts";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const plugin = await mkdtemp(join(tmpdir(), "lv-web-"));
const marker = "\tself.contribute(SessionParts, [";
const sockets = `{
  window.liveControl = {replies: []};
  window.fixtureSockets = [];
  const Socket = window.WebSocket;
  window.WebSocket = class extends Socket {
    constructor(...args) {
      if (window.liveControl.offline) throw new Error("Fixture is offline");
      super(...args);
      window.fixtureSockets.push(this);
    }
  };
}`;
const scope = "document.querySelector('[data-live-fixture]')";
const items = "document.querySelector('[data-live-items]')";
const input = "document.querySelector('[data-live-input]')";
const includes = text => `${items}?.textContent.includes(${JSON.stringify(text)})`;
async function wait(browser, expression) {
	for (let n = 0; n < 140; n++) {
		if (await browser.evaluate(`Boolean(${expression})`)) return;
		await new Promise(resolve => setTimeout(resolve, 80));
	}
	const fixture = await browser.evaluate(`JSON.stringify({ markup: ${scope}?.outerHTML, page: document.body.innerText.slice(-700), ids: !!sessionStorage.getItem('fixture-live-ids') })`);
	throw new Error(`Missing ${expression}: ${fixture}; page errors=${JSON.stringify(browser.errors)}`);
}
const fill = async (browser, text) => {
	await wait(browser, `${input} && !${input}.disabled`);
	await browser.type("[data-live-input]", text);
	await wait(browser, `!document.querySelector('[data-live-add]').disabled`);
	await browser.evaluate("document.querySelector('[data-live-add]').click()");
};
let page, editor;
try {
	await cp(process.cwd(), plugin, { recursive: true, filter: path => !relative(process.cwd(), path) ||
		/^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	await cp("tests/fixtures/live-test-view.tsx", join(plugin, "live-test-view.tsx"));
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	const web = join(plugin, "web.tsx");
	const code = await readFile(web, "utf8");
	assert.equal(code.split(marker).length, 2);
	const title = 'gallery: "GenUI gallery"';
	assert.equal(code.split(title).length, 2);
	await writeFile(web, `import { LiveTestView } from "./live-test-view.tsx";\n` + code.replace(title, 'liveTest: "Live fixture", ' + title).replace(marker,
		`${marker}\n\t\tsidePart({ token: plugin("son.genui").sidePart("live-test"), title: messages.message("liveTest"), icon: CodeIcon, component: LiveTestView }),`));
	page = await openPage({ plugins: [plugin, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, ownServer: "Synthetic Live state" }, context);
	const { server, browser: observer, as } = page;
	console.log("Synthetic Pi page opened.");
	const folder = join(server.home, "live-fixture"); await mkdir(folder);
	const [pi, origin, sibling, machine] = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const parent = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const make = name => makeWorkspace(things, SessionWorkspace, { workspace: parent, name, by: { kind: "person", person: as.person },
			input: { location: { kind: "folder", location: { machine, folder } } }, }, ctx);
		return [parent, (await make("Live test session")).workspace, (await make("Unrelated test session")).workspace, machine];
	}, context);
	const root = (principal, fn) => server.host.root(fn, context, { principal });
	const worker = session => ({ kind: "worker", session });
	const seed = async (session, label) => {
		const id = uuidv7();
		await root(worker(session), async ctx => (await ctx.get(LiveEdit, { session })).create({ id,
			initial: { version: 1, title: label, items: [{ id: uuidv7(), label }] } }, ctx));
		return id;
	};
	const id = await seed(origin, "Milk");
	const other = await seed(sibling, "Private to this other test session");
	const path = session => targetPath([pi, session], { kind: "workspace", workspace: session });
	const putIds = b => b.evaluate(`sessionStorage.setItem('fixture-live-ids',${JSON.stringify(JSON.stringify({ [origin]: id, [sibling]: other }))})`);
	const observe = async b => { await b.call("Page.addScriptToEvaluateOnNewDocument", { source: sockets }); await putIds(b); };
	const openFixture = async browser => {
		await wait(browser, "document.querySelector('[data-coding-add]')");
		await browser.evaluate("document.querySelector('[data-coding-add]').click()");
		const entry = "[...document.querySelectorAll('[data-coding-add-item]')].find(item=>item.textContent.trim()==='Live fixture')";
		await wait(browser, entry);
		await browser.evaluate(`(${entry}).click()`);
	};
	const openLive = async (browser, session) => { await browser.open(`${page.origin}${path(session)}`); await openFixture(browser); };
	await observe(observer); await openLive(observer, origin); await wait(observer, includes("Milk"));
	const participant = await person(server, { name: "Live editor", in: [origin, sibling], role: "participant" }, context);
	const signIn = await server.host.root(async ctx => (await ctx.get(SignIns, {})).issue({
		person: participant.person, name: participant.name, provider: "test", subject: participant.person, label: "Live fixture", kind: "browser",
	}, ctx), context);
	editor = await Browser.start();
	await editor.size(DESKTOP); await editor.open(`${page.origin}/_pi-roam/signed-in`);
	await editor.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(signIn.token)})`);
	await observe(editor); await openLive(editor, origin); await wait(editor, includes("Milk"));
	const asClient = await server.client(as, context);
	const privateValue = JSON.stringify({ draft: "Personal fixture text", submitted: { decision: "fixture answer" } });
	await asClient.root(async ctx => (await ctx.get(PrivateState, { key: id })).save({ revision: 0, value: privateValue }, ctx), context);
	const mediaTarget = { id: uuidv7(), machine, conversation: "1", kind: "image" };
	const mediaReader = { workspace: origin, person: as.person };
	await server.host.root(async ctx => (await ctx.get(PermissionStore, {})).register({ workspace: origin, target: mediaTarget }, ctx), context);
	const inspectMedia = () => server.host.root(async ctx => (await ctx.get(PermissionStore, {})).inspect({ reader: mediaReader, target: mediaTarget }, ctx), context);
	const beforeMedia = await inspectMedia();
	const read = session => asClient.root(async ctx => (await ctx.get(LiveState, { session, id: session === origin ? id : other })).snapshot(ctx), context);
	const setRole = role => asClient.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: origin }), "share")
		.setRole({ party: { kind: "person", person: participant.person }, role }, ctx), context);

	await fill(observer, "Potatoes"); await wait(editor, includes("Potatoes"));
	await fill(editor, "Bread"); await wait(observer, includes("Bread"));
	const agentThing = (await root(worker(origin), async ctx =>
		(await ctx.get(SessionAccess, { session: origin, callerKey: callerKey(worker(origin)) })).answer.value)).agentThing;
	const model = await testModelProvider(server, { workspace: pi, by: as, name: "Live synthetic model", script: [
		callsAnswer([{ tool: "codemode", args: { code: `return await tools.son__genui__live_change(${JSON.stringify({ id, change: { kind: "add", label: "Bananas" } })});` } }]),
		"Worker added Bananas.",
	] }, context);
	await asClient.root(async ctx => {
		await withTicks(await ctx.get(AgentKind.contract, { workspace: origin, thing: agentThing }), "configure")
			.setModel({ conversation: "1", model: { provider: model, model: ids.model("faux-1"), thinking: "off" } }, ctx);
		await withTicks(await ctx.get(AgentConversation, { session: origin, conversation: "1" }), "send")
			.submit({ parts: ["Add Bananas to the Live fixture."], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	}, context);
	await wait(editor, includes("Bananas")); await wait(observer, includes("Bananas"));
	await wait(observer, "document.body.innerText.includes('Worker added Bananas.')");
	const editorUrl = await editor.evaluate("location.href");
	await editor.open(editorUrl); await wait(editor, includes("Bananas"));
	console.log("Two views converged with the real worker; fresh page rehydrated.");

	// Park before acquiring the edit hold. After disconnect/revoke/restore, the old invocation still has its old abort signal.
	const before = await read(origin);
	await editor.evaluate("liveControl.gate='send'");
	await fill(editor, "Must not replay"); await wait(editor, "liveControl.entered==='send'");
	await editor.evaluate("liveControl.offline=true; fixtureSockets.forEach(socket=>socket.close())");
	await wait(editor, `!${items} && ${scope}?.dataset.liveFixture!=='ready'`);
	await setRole("viewer"); await setRole("participant");
	await editor.evaluate("liveControl.resume(); liveControl.gate='sync'; liveControl.offline=false");
	await wait(editor, "liveControl.entered==='sync'");
	assert.equal(await editor.evaluate(`Boolean(${items} || ${input})`), false, "Connected without a fresh response remains hidden");
	await editor.evaluate("liveControl.resume()"); await wait(editor, includes("Bananas"));
	assert.equal(await editor.evaluate(`${input}.value`), "");
	assert.deepEqual(await read(origin), before);

	// Downgrade while still online cancels a parked write; a committed but late reply is ignored on access loss.
	await editor.evaluate("liveControl.gate='send';liveControl.entered='' ");
	await fill(editor, "Not after downgrade"); await wait(editor, "liveControl.entered==='send'");
	await setRole("viewer"); await wait(editor, `${input}?.disabled && ${input}.value === ''`);
	await editor.evaluate("liveControl.resume()"); assert.deepEqual(await read(origin), before);
	await setRole("participant"); await wait(editor, `${input} && !${input}.disabled`);
	const lateReceipts = await editor.evaluate("liveControl.replies.length");
	await editor.evaluate("liveControl.gate='reply';liveControl.entered='' ");
	await fill(editor, "Committed before denial"); await wait(editor, "liveControl.entered==='reply'");
	await wait(observer, includes("Committed before denial"));
	await setRole("none"); await wait(editor, `!${items} && !${input}`);
	await editor.evaluate("liveControl.resume()");
	await wait(editor, `liveControl.replies.length === ${lateReceipts + 1} && liveControl.replies.at(-1)==='ignored'`);
	assert.equal((await read(origin)).items.filter(item => item.label === "Committed before denial").length, 1);
	await setRole("participant"); await wait(editor, includes("Committed before denial"));

	// A recoverable member failure or absent collection is fail-closed even if the raw ref stays live.
	for (const fault of ["failed", "null"]) {
		const prior = await read(origin);
		const starts = await editor.evaluate("liveControl.watchStarts");
		const replies = await editor.evaluate("liveControl.replies.length");
		await editor.evaluate("liveControl.gate='send';liveControl.entered='' ");
		await fill(editor, `Not after ${fault}`); await wait(editor, "liveControl.entered==='send'");
		await editor.evaluate(`liveControl.inject(${JSON.stringify(fault)})`);
		await wait(editor, `!${items} && !${input}`);
		assert.equal(await editor.evaluate("liveControl.rawState()"), "live");
		await editor.evaluate("liveControl.resume(); liveControl.gate='sync'; liveControl.entered=''; liveControl.inject('recover')");
		await wait(editor, "liveControl.entered==='sync'");
		assert.equal(await editor.evaluate(`Boolean(${items})`), false);
		await wait(editor, `liveControl.replies.length === ${replies + 1} && liveControl.replies.at(-1)==='ignored'`);
		await editor.evaluate("liveControl.resume()"); await wait(editor, includes("Committed before denial"));
		assert.equal(await editor.evaluate("liveControl.watchStarts"), starts, "Recovered on the same still-open watch");
		assert.deepEqual(await read(origin), prior);
	}

	// A successful synchronization reply from an earlier generation must not undo null/failed invalidation.
	const syncReplies = await editor.evaluate("liveControl.syncReplies");
	await editor.evaluate("liveControl.gate='sync-reply';liveControl.entered='';liveControl.inject('failed');liveControl.inject('recover')");
	await wait(editor, "liveControl.entered==='sync-reply'");
	await editor.evaluate("liveControl.inject('null');liveControl.resume()");
	await wait(editor, `liveControl.syncReplies === ${syncReplies + 1}`);
	assert.equal(await editor.evaluate(`Boolean(${items} || ${input})`), false);
	await editor.evaluate("liveControl.inject('recover')");
	await wait(editor, includes("Committed before denial"));

	// A session switch must not carry an unsent edit into either session.
	const oldSession = await read(origin), newSession = await read(sibling);
	const switchedReceipts = await editor.evaluate("liveControl.replies.length");
	await editor.evaluate("liveControl.gate='send';liveControl.entered='' ");
	await fill(editor, "Not after session switch"); await wait(editor, "liveControl.entered==='send'");
	const siblingLink = `[data-coding-row=${JSON.stringify(sibling)}]`;
	await editor.click(siblingLink);
	await wait(editor, `document.querySelector('[data-coding-session=${JSON.stringify(sibling)}]')`);
	assert.equal(await editor.evaluate(`Boolean(${includes("Committed before denial")})`), false);
	await editor.evaluate("liveControl.resume()");
	await wait(editor, `liveControl.replies.length === ${switchedReceipts + 1} && liveControl.replies.at(-1)==='ignored'`);
	await openFixture(editor); await wait(editor, includes("Private to this other test session"));
	assert.deepEqual(await read(origin), oldSession); assert.deepEqual(await read(sibling), newSession);
	assert.equal(await editor.evaluate(`${input}.value`), "");
	const personal = await asClient.root(async ctx => (await ctx.get(PrivateState, { key: id })).current.value, context);
	assert.equal(personal.value, privateValue); assert.equal(personal.revision, 1);
	assert.deepEqual(await inspectMedia(), beforeMedia);
	await wait(observer, "document.body.innerText.includes('Worker added Bananas.')");
	assert.deepEqual(server.errors, []);
	assert.deepEqual(observer.errors, []);
	assert.deepEqual(editor.errors, []);
	console.log("Parked edits cancelled; recoverable failed/null watches hid data, and stale replies stayed hidden until fresh authority.");
} finally { try { await editor?.close(); } finally { await page?.close(context); await rm(plugin, { recursive: true, force: true }); } }
