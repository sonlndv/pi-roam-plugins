import assert from "node:assert/strict";
import { allowInlineForReader } from "./inline-display-fixture.mjs";
import { cp, mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { mock } from "node:test";
import { join, parse, relative, sep } from "node:path";
import { BACKGROUND_CONTEXT as context, callerKeyOf, SIGN_IN_STORAGE, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, Browser, DESKTOP, PHONE, TEST_MODEL_PROVIDER, callsAnswer, ids, openPage, owner, person, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "000-genui-media-permission-"));
const plugin = join(root, "plugin");
const fixture = join(root, "fixture");
const receipts = join(root, "requests.jsonl");
const home = process.env.HOME;
const requests = [
	{ kind: "image", label: "Private photo" },
	{ kind: "video", label: "Silent clip" },
	{ kind: "image", label: "Another photo" },
	{ kind: "image", label: "Declined photo" },
	{ kind: "image", label: "Competing reviews" },
	{ kind: "image", label: "Dropped response" },
	{ kind: "image", label: "Changed selection" },
	{ kind: "image", label: "Long file name" },
];
const longName = `${"scenery-".repeat(13)}end.png`;
const shot = (browser, name) => process.env.GENUI_MEDIA_SHOTS ? browser.screenshot(join(process.env.GENUI_MEDIA_SHOTS, `${name}.png`)) : undefined;

const card = label => `[...document.querySelectorAll('figure[data-genui-media]')].find(el=>el.querySelector('figcaption').textContent===${JSON.stringify(label)})`;
const [photo, clip, another, declined, contest, dropped, changed, long] = requests.map(item => card(item.label));
const imageEl = `${photo}?.querySelector('img')`;
const videoEl = `${clip}?.querySelector('video')`;
const review = `document.querySelector('[data-genui-review]')`;
const manager = `document.querySelector('[data-genui-access]')`;
const item = value => `document.querySelector('[data-pick-option="${value}"]')`;
const picker = `document.querySelector('[data-files-picker=file]')`;
const fileRows = `(${picker}?.querySelectorAll('[data-files-entry]') ?? [])`;
const entry = name => `[...${fileRows}].find(el=>el.dataset.filesEntry===${JSON.stringify(name)})`;
const row = label => `[...(${review}?.querySelectorAll('button') ?? [])].find(el=>el.textContent.trim().startsWith(${JSON.stringify(label)}))`;
const action = (scope, label) => `[...(${scope}?.querySelectorAll('button') ?? [])].find(el=>el.textContent.trim()===${JSON.stringify(label)})`;
const fileReview = (file, label) => `${action(review, label)} && ${review}.querySelectorAll('bdi[dir=ltr]').length===1 &&
	${review}.querySelector('bdi[dir=ltr]').textContent===${JSON.stringify(file)}`;

function controls(b) {
	async function wait(expr, goal) {
		for (let i = 0; i < 140; i++) {
			if (await b.evaluate(`Boolean(${expr})`)) return;
			await new Promise(resolve => setTimeout(resolve, 80));
		}
		throw new Error(`Timed out: ${goal}`);
	}
	async function press(expr, goal) {
		await wait(`${expr} && !${expr}.disabled`, goal);
		await b.evaluate(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{${expr}.focus();resolve()})))`);
		assert.ok(await b.evaluate(`${expr}===document.activeElement`), goal);
		await b.enter();
	}
	async function reveal(figure) {
		const details = `${figure}?.querySelector('details')`;
		await wait(`(${figure}?.scrollIntoView({block:'center'}), ${details}?.querySelector('summary'))`, "Private choice disclosure is available");
		if (!await b.evaluate(`${details}.open`)) await press(`${details}.querySelector('summary')`, "Choose your own file…");
		await wait(`${details}.open`, "Private actions are deliberately revealed");
	}
	async function choose(figure, ...entries) {
		await reveal(figure);
		await wait(`(${figure}?.scrollIntoView({block:'center'}), ${action(figure, "Choose a file…")})`, "Review is available");
		await press(action(figure, "Choose a file…"), "Review the request");
		await wait(picker, "Native file picker");
		await b.settled("[data-sheet-frame]");
		await wait(`document.activeElement.closest('[data-sheet-frame]')`, "Native picker has keyboard focus");
		for (const name of entries) await press(entry(name), "Select an entry");
	}
	async function pick(label, value) {
		await press(row(label), `Open ${label}`);
		await press(item(value), `Pick ${value}`);
		await wait(`!${item(value)}`, "Native options dismissed");
	}
	async function manage() {
		if (await b.evaluate(`!!${manager}`)) return;
		await press(`document.querySelector('[data-coding-add]')`, "Open the session's + menu");
		await wait(`document.querySelector('[data-coding-add-item]')`, "Session side entries");
		const item = `[...document.querySelectorAll('[data-coding-add-item]')].find(el=>el.textContent.trim()==='Media access')`;
		assert.ok(await b.evaluate(`!!${item}`), "Media access is available without opening a request");
		await press(item, "Manage session media");
	}
	return { wait, press, reveal, choose, pick, manage };
}

async function checkImageBytes(browser, element, file) {
	// Read Chromium's completed response, never fetch a one-time link again.
	const { frameTree } = await browser.call("Page.getResourceTree");
	const resource = await browser.call("Page.getResourceContent", { frameId: frameTree.frame.id, url: await browser.evaluate(`${element}.currentSrc`) });
	assert.deepEqual(Buffer.from(resource.content, "base64"), await readFile(file), "Delivered bytes match the original image");
}

async function switchTabs(browser, element, freeze = false) {
	const { wait } = controls(browser);
	await browser.call("Emulation.setFocusEmulationEnabled", { enabled: false });
	await browser.evaluate(`{
		window.previewBefore = ${element};
		window.srcBefore = previewBefore.currentSrc;
		window.positionBefore = previewBefore.currentTime;
		window.urls = new Set([srcBefore]);
		window.observeLinks = new MutationObserver(() => {
			const link = ${element}?.src;
			if (link) urls.add(link);
		});
		observeLinks.observe(previewBefore.closest('figure'), { subtree:true, attributes:true, childList:true });
		window.lifecycle = [];
		for (const event of ['freeze','resume']) document.addEventListener(event,()=>lifecycle.push(event),{once:true});
	}`);
	const { targetId } = await browser.call("Target.createTarget", { url: "about:blank", browserContextId: browser.context, newWindow: false });
	try {
		await browser.call("Target.activateTarget", { targetId });
		await wait("document.hidden", "Same browser tab went to background");
		if (freeze) {
			await browser.call("Page.setWebLifecycleState", { state: "frozen" });
			await browser.call("Page.setWebLifecycleState", { state: "active" });
		}
	} finally {
		await browser.call("Page.bringToFront");
		await browser.call("Target.closeTarget", { targetId });
		await browser.call("Emulation.setFocusEmulationEnabled", { enabled: true });
	}
	await wait("!document.hidden", "Returned to the original tab");
	await browser.evaluate("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))");
	if (freeze) {
		await wait("lifecycle.includes('freeze') && lifecycle.includes('resume') && !previewBefore.isConnected", "Suspension discards stale media");
	} else {
		assert.ok(await browser.evaluate(`previewBefore.isConnected && previewBefore===${element} && previewBefore.currentSrc===srcBefore && previewBefore.currentTime===positionBefore`), "A normal tab switch keeps the authorized media and play position");
	}
	assert.equal(await browser.evaluate("observeLinks.disconnect(); urls.size"), 1, "No extra personal links delivered across a tab switch");
}

let t;
const extraBrowsers = [];
async function openReader(reader, path) {
	const { server, origin } = t;
	const signIn = await server.host.root(async ctx => (await ctx.get(SignIns, {})).issue({
		person: reader.person, name: reader.name, provider: "test", subject: reader.person, label: "Media fixture", kind: "browser",
	}, ctx), context);
	const tab = await Browser.start();
	extraBrowsers.push(tab);
	await tab.size(DESKTOP);
	await tab.open(`${origin}/_pi-roam/signed-in`);
	await tab.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(signIn.token)})`);
	await tab.call("Page.addScriptToEvaluateOnNewDocument", { source: `{
		const NativeSocket = WebSocket;
		window.testSockets = [];
		window.backlog = []; window.flush = () => {
			window.dropResponses = false;
			for(const replay of backlog.splice(0)) replay();
		};
		window.WebSocket = class extends NativeSocket {
			constructor(...args) {
				super(...args);
				testSockets.push(this);
				this.addEventListener('message', event=>{
					if (!window.dropResponses) return;
					event.stopImmediatePropagation();
					backlog.push(()=>this.dispatchEvent(new MessageEvent('message', { data: event.data })));
				}, true);
			}
		};
	}` });
	await allowInlineForReader(tab, url => tab.open(origin + url), path, "/");
	return tab;
}

try {
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	await mkdir(fixture);
	await writeFile(join(fixture, "plugin.json"), JSON.stringify({
		name: "son.media-fixture", title: "Media fixture", description: "Collects request fences", version: "1.0.0", default: "on", requires: ["pi.harness", "son.genui"],
	}));
	await writeFile(join(fixture, "worker.ts"), `import { agentTool, defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { appendFile } from "node:fs/promises";
export default defineFacet((_host, self) => self.contribute(HarnessPlugins, [defineExtension({name:"son.media-fixture.wrapper", namespace:{name:"fixture", description:"Fixture"}, tools:[defineTool({
  name:agentTool("fixture", "request"), description:"Collect the real media tool's response.", direct:true,
  parameters:obj({kind:str(), label:str()}), async execute(args, api, ctx) {
    const result = await api.executeTool("son__genui__request_media", args, ctx, {key:"request"});
    const empty = args.label === "Private photo" ? await api.commit(async tx=>{
      const record = await tx.createConversation({ownership:{kind:"ownerless"}});
      return conversationKey(record.id);
    }, ctx) : undefined;
    await appendFile(${JSON.stringify(receipts)}, JSON.stringify({ label:args.label, text:result.structuredOutput, error:!!result.isError, empty })+"\\n");
    return {output:[{type:"text",text:"Recorded request."}]};
  }
})]})]));`);
	t = await openPage({ plugins: [plugin, fixture, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, idleMs: 30_000 }, context);
	const { browser: b, server, as } = t;
	process.env.HOME = server.home;
	const { wait, press, reveal, choose, pick, manage } = controls(b);
	const project = join(server.home, "project");
	const folder = join(server.home, "outside-gallery");
	await mkdir(project);
	await mkdir(folder);
	const image = join(folder, "original.png");
	const video = join(folder, "silent.webm");
	await cp("tests/fixtures/picture-preview.png", image);
	await cp("tests/fixtures/silent-preview.webm", video);
	await cp(image, join(project, "viewer.png"));
	await mkdir(join(root, "photos"));
	await cp(image, join(root, "photos", "outside.png"));
	await cp(image, join(folder, longName));
	await cp(image, join(folder, "replace.png"));
	const by = { kind: "person", person: as.person };
	const { pi, session, agent, machine } = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const pi = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const { workspace: session } = await makeWorkspace(things, SessionWorkspace, {
			workspace: pi, name: "Permission fixture", by,
			input: { location: { kind: "folder", location: { machine, folder: project } } },
		}, ctx);
		const gives = await ctx.get(Gives, { workspace: session, callerKey: callerKeyOf(by) });
		const rows = await until(gives.answers, list => Object.values(list).some(row => row.kind === AgentKind.name), ctx);
		const agent = Object.entries(rows).find(([, row]) => row.kind === AgentKind.name && row.depth === 0)[0];
		return { pi, session, agent, machine };
	}, context);
	const path = targetPath([pi, session], { kind: "workspace", workspace: session });
	await t.open(path);
	await manage();
	await wait(`document.body.innerText.includes('No active media access')`, "No blanket permission exists");
	await allowInlineForReader(b, t.open, path);
	const client = await server.client(as, context);
	async function turn(name, script) {
		const provider = await testModelProvider(server, { workspace: pi, by: as, name, script }, context);
		await client.root(async ctx => {
			await withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
				.setModel({ conversation: "1", model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
			await withTicks(await ctx.get(AgentConversation, { session, conversation: "1" }), "send")
				.submit({ parts: [name], whenBusy: "followUp", requestId: uuidv7() }, ctx);
		}, context);
	}
	await turn("Request previews", [callsAnswer(requests.map(args => ({ tool: "fixture__request", args }))), "Requests ready."]);
	await wait(`document.body.innerText.includes('Requests ready.')`, "Worker registration");
	const results = (await readFile(receipts, "utf8")).trim().split("\n").map(JSON.parse);
	const fences = requests.map(({ kind, label }) => {
		const result = results.find(item => item.label === label);
		assert.ok(result && !result.error, "The worker registered a path-free request");
		assert.doesNotMatch(result.text, /outside-gallery|https?:\/\//);
		const match = result.text.match(/```genui-media\n(\{[^\n]+\})\n```/);
		assert.ok(match);
		const spec = JSON.parse(match[1]);
		assert.deepEqual(spec, { kind, label, requestRef: spec.requestRef });
		assert.ok(spec.requestRef);
		return match[0];
	});
	await turn("Show requests", [fences.slice(0, 4).join("\n\n")]);
	await wait(`(${photo}?.scrollIntoView({block:'center'}), ${photo}?.querySelector('details:not([open]) summary'))`, "Unbound requests quietly offer an optional private choice");
	assert.ok(await b.evaluate(`!document.querySelector('figure :is(img,video)')`), "A request grants nothing on render");
	await choose(photo, "outside-gallery", "original.png");
	await wait(action(review, "Allow once"), "File confirmation");
	await shot(b, "desktop-once");
	assert.ok(await b.evaluate(`${review}.textContent.includes(${JSON.stringify(image)}) && ${review}.textContent.includes('This device')`), "Resolved file and machine");
	assert.ok(await b.evaluate(`!${row("Ends")} && !${imageEl}`), "No permission or time limit before opting in");
	await press(action(review, "Cancel"), "Abandon draft");
	await wait(`!${review} && document.activeElement===${action(photo, "Choose a file…")}`, "Return focus on cancel");
	await choose(photo, "outside-gallery", "silent.webm");
	await wait(`${review}?.querySelector('[role=alert]')?.textContent.includes('Selection unavailable')`, "Wrong kind cannot be approved");
	assert.ok(!await b.evaluate(`!!${action(review, "Allow once")}`));
	await press(action(review, "Cancel"), "Discard unavailable selection");
	await choose(photo, "outside-gallery", "original.png");
	await press(action(review, "Allow once"), "Approve one preview");
	await wait(`${imageEl}?.naturalWidth > 0`, "Read original image");
	await wait(`${photo}.querySelector('[role=status]')===document.activeElement`, "Return focus on approval");
	assert.ok(await b.evaluate(`!${photo}.querySelector('button')`), "One-time preview has no File pane or repeat action");
	await checkImageBytes(b, imageEl, image);
	console.log("Verified real worker, native picker, private file review, cancel, wrong kind and one-time image bytes.");
	await choose(declined, "outside-gallery", "original.png");
	await pick("Access", "session");
	await pick("Ends", "hours");
	await switchTabs(b, imageEl);
	assert.ok(await b.evaluate(`${row("Ends")}?.textContent.includes('In 4 hours')`), "A healthy foreground refresh keeps the open review");
	await press(action(review, "Cancel"), "Discard the unspent draft");
	await b.evaluate(`${imageEl}.dispatchEvent(new Event('error'))`);
	await wait(`${photo}.textContent.includes('Request a new preview') && !${photo}.querySelector('button')`, "No retry for a spent one-time link");
	await reveal(declined);
	await press(action(declined, "Deny"), "Deny the other request");
	await wait(`${declined}.textContent.includes('denied') && !${declined}.querySelector('button')`, "Denial is terminal");
	await b.reload();
	await wait(`(${photo}?.scrollIntoView({block:'center'}), ${photo}?.textContent.includes('One-time preview used'))`, "Consumed after reload");
	assert.ok(!await b.evaluate(`!!${imageEl}`));
	await choose(clip, "outside-gallery", "silent.webm");
	await pick("Access", "session");
	await wait(`${row("Ends")}?.textContent.includes('In 1 hour')`, "Pi one-hour default");
	await press(row("Ends"), "Open Ends");
	await wait(item("week"), "All Pi Ends choices");
	await b.settled('[data-pick-option="hour"]');
	await shot(b, "desktop-ends");
	assert.deepEqual(await b.evaluate(`[...document.querySelectorAll('[data-pick-option]')].map(el=>el.textContent.trim())`),
		["In 1 hour", "When I take it back", "In 15 minutes", "In 4 hours", "In a day", "In a week"]);
	await press(item("minutes"), "Use fifteen minutes");
	await pick("Where", "folder");
	await press(`document.querySelector('[data-files-use]')`, "Choose the containing folder");
	await wait(`${review}?.textContent.includes('subfolders')`, "Folder scope warning");
	await shot(b, "desktop-folder");
	assert.ok(await b.evaluate(`${review}.textContent.includes(${JSON.stringify(video)}) && ${review}.textContent.includes(${JSON.stringify(`Folder: ${folder}`)})`), "Initial file and folder are separate");
	const tab = await openReader(as, path);
	const other = controls(tab);
	await other.choose(another, "outside-gallery", "original.png");
	await other.pick("Access", "session");
	await other.pick("Where", "folder");
	await other.press(`document.querySelector('[data-files-use]')`, "Prepare another folder review");
	await other.wait(`${review}?.textContent.includes('subfolders')`, "Leave review open in another tab");
	await press(action(review, "Allow for this session"), "Approve the folder");
	await wait(`${videoEl}?.videoWidth > 0`, "Read original video");
	assert.ok(await b.evaluate(`${clip}.querySelector('time')?.dateTime`), "Absolute end");
	const bytes = await b.evaluate(`fetch(${videoEl}.currentSrc).then(response=>response.arrayBuffer()).then(buf=>Array.from(new Uint8Array(buf)))`);
	assert.deepEqual(Buffer.from(bytes), await readFile(video), "Delivered bytes match the original video");
	await b.evaluate(`(async()=>{const el=${videoEl}; el.muted=true; el.currentTime=el.duration/2; await el.play()})()`);
	await wait(`${videoEl}.currentTime > ${videoEl}.duration/2`, "Playback after seeking");
	assert.equal(await b.evaluate(`fetch(${videoEl}.currentSrc, {headers:{Range:'bytes=1-8'}}).then(r=>r.status)`), 206, "A video link accepts ranges");
	await b.evaluate(`void (window.spentVideo=${videoEl}.currentSrc); ${videoEl}.dispatchEvent(new Event('error'))`);
	await press(action(clip, "Retry preview"), "Renew an unavailable video in an active session");
	await wait(`${videoEl}?.videoWidth > 0 && ${videoEl}.currentSrc!==spentVideo`, "New verified video URL");
	await b.evaluate(`(()=>{const el=${videoEl}; el.pause(); el.currentTime=el.duration/3})()`);
	await wait(`!${videoEl}.seeking && ${videoEl}.currentTime>0`, "Set a distinct play position");
	await switchTabs(b, videoEl);
	console.log("Verified a same-browser tab switch kept an open review, one-time image and video position with one URL per displayed item.");
	const checking = `${review}?.textContent.includes('Checking your selection') && backlog.length>0`;
	const cancel = action(review, "Cancel");
	const coveredImage = `${another}?.querySelector('img')`;
	await tab.evaluate("window.dropResponses=true");
	await other.pick("Access", "once");
	await other.wait(checking, "File-only review is awaiting confirmation");
	await tab.settled("[data-sheet-frame]");
	assert.ok(await tab.evaluate("document.activeElement.blur(); document.activeElement===document.body"), "Focus lost while checking");
	await tab.evaluate("flush()");
	await other.wait(fileReview(image, "Allow once"), "Changing only Access never issues a preview");
	await tab.settled("[data-sheet-frame]");
	assert.ok(await tab.evaluate(`${review}.contains(document.activeElement) && !${coveredImage}`), "Restore missing focus inside the review without issuing");
	await other.pick("Access", "session");
	await other.pick("Where", "folder");
	await other.press(`document.querySelector('[data-files-use]')`, "Review the existing folder");
	await other.wait(`${review}?.textContent.includes('subfolders') && ${review}.textContent.includes('60 seconds') && ${review}.textContent.includes('an hour')`, "Explain both transfer lifetimes for an image-led folder");
	await tab.evaluate("window.dropResponses=true");
	await other.pick("Where", "file");
	await other.wait(checking, "Where is rechecking the file, not issuing a preview");
	await tab.settled("[data-sheet-frame]");
	for (const type of ["keyDown", "keyUp"]) await tab.call("Input.dispatchKeyEvent", { type, key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 });
	assert.ok(await tab.evaluate(`${cancel}===document.activeElement && !${cancel}.disabled`), "Tab reaches Cancel while checking");
	await tab.evaluate("flush()");
	await other.wait(fileReview(image, "Allow for this session"), "Changing only Where never issues a preview");
	await tab.settled("[data-sheet-frame]");
	assert.ok(await tab.evaluate(`${cancel}===document.activeElement`), "Late confirmation must not take focus from Cancel");
	assert.ok(await tab.evaluate(`!${coveredImage}`), "No preview without a new file selection or approval");
	await tab.enter();
	const returned = `!${review} && !${coveredImage} && ${action(another, "Choose a file…")}===document.activeElement`;
	await other.wait(returned, "Cancel returns to the unissued request");
	await other.wait(`(${clip}?.scrollIntoView({block:'center'}), ${videoEl}?.videoWidth > 0)`, "Session preview reopens in another tab");
	await other.wait(`${photo}?.textContent.includes('One-time preview used') && !${imageEl}`, "No access to one-time bytes in another tab");
	await other.manage();
	await other.wait(`${manager}?.textContent.includes('Folder on This device') && ${manager}.querySelector('time')`, "Find the active folder");
	await shot(tab, "desktop-active");
	await choose(another, "outside-gallery", "original.png");
	const late = `${another}?.querySelector('img')`;
	await wait(`${late}?.naturalWidth > 0 && !${review}`, "The initiating tab decodes a covered image without another approval");
	await other.wait(`${late}?.naturalWidth > 0`, "The second tab can reopen a covered image");
	await b.call("Fetch.enable", { patterns: [{ resourceType: "Image" }] });
	await b.reload();
	await wait(`(${another}?.scrollIntoView({block:'center'}), ${late}?.src && !${late}.complete)`, "A covered image is still loading after reload");
	await wait(`${videoEl}?.videoWidth > 0`, "Video reopens after a reload");
	await b.evaluate(`(async()=>{const el=window.testVideo=${videoEl}; el.muted=true; el.loop=true; await el.play()})()`);
	await other.press(action(manager, "Take back access"), "Withdraw while playing in another tab");
	await other.wait(`${manager}?.textContent.includes('No active') && !${videoEl} && !${late}`, "Withdrawal drops all covered media");
	await other.wait(`${manager}.querySelector('h2')===document.activeElement`, "Return focus on withdrawal");
	await wait(`!${late} && !${videoEl} && !testVideo.isConnected && testVideo.paused && testVideo.readyState===0 && !testVideo.hasAttribute('src')`, "Revocation stops playback and pending loads");
	await b.call("Fetch.disable");
	await wait(`${clip}.textContent.includes('Access taken back') && ${another}.textContent.includes('Access taken back') && !${late}`, "Both requests become reviewable again");
	await shot(b, "desktop-revoked");
	console.log("Verified six Ends choices, video playback, session reopen, folder reuse, cross-tab withdrawal during playback and a delayed image response.");
	await choose(clip, "outside-gallery", "silent.webm");
	await pick("Access", "session");
	await pick("Ends", "minutes");
	await press(action(review, "Allow for this session"), "Approve only the file");
	await wait(`${videoEl}?.videoWidth > 0`, "File-only approval");
	await other.wait(`${videoEl}?.videoWidth > 0`, "Second tab can play the session file");
	await other.choose(another, "outside-gallery", "original.png");
	await other.wait(fileReview(image, "Allow once"), "Another review open for the unrelated file");
	await tab.call("Network.enable");
	const network = offline => tab.call("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
	await network(true);
	await tab.evaluate(`testSockets.forEach(socket => socket.close())`);
	await other.wait(`document.querySelector('[data-connection]') && !${review} && !${videoEl} && !${action(manager, "Take back access")}`, "Disconnect closes reviews, previews and management");
	await choose(another, "outside-gallery", "original.png");
	await wait(fileReview(image, "Allow once"), "A different file still requires its own approval");
	await b.settled("[data-sheet-frame]");
	assert.ok(await b.evaluate(`!${coveredImage}`), "File-only access never opens another file");
	await press(cancel, "Another file still needs approval");
	await wait(returned, "Cancel returns before the clock changes");
	const end = Date.parse(await b.evaluate(`${clip}.querySelector('time').dateTime`));
	const realNow = Date.now;
	const shift = end - realNow() - 1800;
	assert.ok(shift > 14 * 60_000 && shift < 15 * 60_000, "Fifteen-minute absolute end");
	Date.now = () => realNow() + shift;
	try {
		await press(action(another, "Deny"), "Trigger a live update near expiry");
		await wait(`!${videoEl} && ${clip}.textContent.includes('Access expired')`, "Live server expiry");
		await network(false);
		await other.wait(`!${videoEl} && ${clip}.textContent.includes('Access expired') && !${imageEl}`, "A reconnect re-inspects without renewing once");
	} finally { Date.now = realNow; }
	console.log("Verified file-only scope and server-timed expiry in both tabs.");
	await turn("More requests", [fences.slice(4).join("\n\n")]);
	await wait(`${long}`, "More public request descriptions");
	await choose(long);
	await pick("Start", "root");
	const outside = await realpath(join(root, "photos", "outside.png"));
	let directory = parse(outside).root;
	const more = `${picker}.querySelector('[data-files-more]')`;
	for (const name of relative(directory, outside).split(sep)) {
		await wait(`${picker}?.dataset.filesPickerAt===${JSON.stringify(directory)}`, "Pi Files lists the exact parent");
		while (await b.evaluate(`!${entry(name)} && !!${more}`)) {
			const count = await b.evaluate(`${fileRows}.length`);
			await press(more, "Show the next page of the folder");
			await wait(`${fileRows}.length>${count}`, "Additional entries loaded");
		}
		await press(entry(name), "Navigate outside Home via Pi Files");
		directory = join(directory, name);
	}
	await wait(`${review}?.textContent.includes(${JSON.stringify(outside)})`, "A reader with Use can review their file outside Home");
	await press(action(review, "Cancel"), "Discard outside selection");
	await b.size({ ...PHONE, width: 320, height: 640 });
	await b.colorScheme("dark");
	await b.evaluate(`document.documentElement.style.fontSize='200%'`);
	await choose(long, "outside-gallery", longName);
	await pick("Access", "session");
	await press(row("Ends"), "Choose an end on the phone");
	await wait(item("takeBack"), "Native phone Ends choices");
	await b.settled('[data-pick-option="takeBack"]');
	assert.ok(await b.evaluate(`[...document.querySelectorAll('[data-pick-option] span')].every(el=>el.scrollWidth<=el.clientWidth+1)`), "Native duration choices are not clipped");
	await shot(b, "phone-ends");
	await press(item("takeBack"), "Until taken back");
	await wait(`${row("Ends")}?.textContent.includes('When I take it back')`, "Phone review");
	assert.ok(await b.evaluate(`[...${review}.querySelectorAll('span,button,bdi')].every(el=>el.scrollWidth<=el.clientWidth+1)`), "No clipped labels, buttons or paths at 320px and 200% text");
	assert.ok(await b.evaluate(`${review}.textContent.includes(${JSON.stringify(longName)}) && ${review}.scrollWidth<=${review}.clientWidth+1`), "Entire resolved path wraps");
	await b.evaluate(`${row("Ends")}.scrollIntoView({block:'end'})`);
	await shot(b, "phone-review");
	const shownPath = `${review}.querySelector('bdi[dir=ltr]')`;
	for (const [name, expr, block] of [["path", shownPath, "start"], ["path-end", shownPath, "end"], ["actions", action(review, "Allow for this session"), "center"]]) {
		await b.evaluate(`${expr}.scrollIntoView({block:'${block}'})`);
		await wait(`(()=>{const el=${expr},lines=[...el.getClientRects()],r=lines.at(${block === "end" ? -1 : 0});
			return lines.every(line=>line.left>=0 && line.right<=innerWidth+1) && el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})()`, `Reach ${name}`);
		await shot(b, `phone-${name}`);
	}
	await press(action(review, "Cancel"), "Abandon phone draft");
	await wait(`!${review} && document.activeElement===${action(long, "Choose a file…")}`, "Phone focus after cancel");
	console.log("Verified a file outside Home and 320px dark review at 200% text, long path, full duration, reachable actions and focus.");
	await b.size(DESKTOP);
	await b.colorScheme("light");
	await b.evaluate(`document.documentElement.style.removeProperty('font-size')`);
	await choose(contest, "outside-gallery", "original.png");
	await other.choose(contest, "outside-gallery", "original.png");
	const allowOnce = action(review, "Allow once");
	const contenders = [b, tab];
	await Promise.all(contenders.map(async browser => {
		await controls(browser).wait(fileReview(image, "Allow once"), "Both tabs review the exact original before competing");
		await browser.settled("[data-sheet-frame]");
	}));
	for (const browser of contenders) await browser.evaluate(`{
		const card = ${contest};
		performance.clearResourceTimings();
		let mounts = 0, loads = 0;
		const loaded = event => { if (event.target instanceof HTMLImageElement && event.target.naturalWidth) loads++; };
		card.addEventListener('load', loaded, true);
		const observer = new MutationObserver(changes => {
			for (const change of changes) for (const node of change.addedNodes)
				if (node instanceof HTMLImageElement || node.querySelector?.('img')) mounts++;
		});
		observer.observe(card, { childList: true, subtree: true });
		window.finishClaim = () => {
			observer.disconnect();
			card.removeEventListener('load', loaded, true);
			const responses = performance.getEntriesByType('resource')
				.filter(row => new URL(row.name).pathname.endsWith('/outside-gallery/original.png'))
				.map(row => row.responseStatus);
			return { mounts, loads, responses };
		};
		${allowOnce}.focus();
	}`);
	for (const browser of contenders) {
		assert.ok(await browser.evaluate(`${allowOnce}===document.activeElement && !${allowOnce}.disabled`), "Both approvals are ready for Enter");
	}
	await Promise.all([b.enter(), tab.enter()]);
	const status = `${contest}?.querySelector('[role=status]')?.textContent`;
	const used = `${status}?.startsWith('One-time preview used.')`;
	await wait(used, "One claim in the first tab");
	await other.wait(used, "Same claim in the other tab");
	// The receipt is visible before the asynchronous preview mounts. Absence of an img isn't a loss.
	const outcomes = await Promise.all(contenders.map(browser => browser.evaluate(status)));
	const issued = outcomes.indexOf("One-time preview used.");
	assert.notEqual(issued, -1, "One tab must receive the one-time receipt");
	assert.match(outcomes[1 - issued], /Delivery can’t be confirmed/, "Only one tab can receive the receipt");
	const issuingTab = contenders[issued];
	const winner = `${contest}.querySelector('img')`;
	await controls(issuingTab).wait(`${winner}?.complete && ${winner}.naturalWidth > 0`, "Only an issuing tab receives the image");
	await checkImageBytes(issuingTab, winner, image);
	assert.equal((await Promise.all(contenders.map(browser => browser.evaluate(`!!${winner}`)))).filter(Boolean).length, 1);
	await switchTabs(issuingTab, winner, true);
	await controls(issuingTab).wait(`${used} && ${status}.includes('Delivery can’t be confirmed') && !${winner}`, "No one-time delivery after a real freeze and resume");
	for (const browser of contenders) {
		const expected = browser === issuingTab ? { mounts: 1, loads: 1, responses: [200] } : { mounts: 0, loads: 0, responses: [] };
		assert.deepEqual(await browser.evaluate("finishClaim()"), expected,
			"Exactly one original image through freeze and resume, no mount or request on the other tab");
	}
	const replace = join(folder, "replace.png");
	await choose(changed, "outside-gallery", "replace.png");
	await wait(allowOnce, "The original is ready for review");
	await writeFile(replace, "changed");
	await press(allowOnce, "Attempt to approve a changed file");
	await wait(`${changed}.querySelector('[role=alert]') && !${changed}.querySelector('img')`, "Replacing a file during review requires a new selection");
	await cp(image, replace);
	await choose(changed, "outside-gallery", "replace.png");
	await pick("Access", "session");
	await pick("Ends", "takeBack");
	await press(action(review, "Allow for this session"), "Approve the replacement after review");
	const restored = `${changed}?.querySelector('img')`;
	await wait(`${restored}?.naturalWidth>0`, "Session image delivered");
	await other.wait(`${restored}?.naturalWidth>0`, "Session image reopened");
	await b.evaluate(`void(window.oldImage=${restored}.currentSrc)`);
	await rename(replace, replace + ".moved");
	await tab.evaluate(`window.dropResponses=true`);
	await other.reveal(long);
	await other.press(action(long, "Deny"), "Refresh access after moving a granted image");
	await wait(action(changed, "Check again"), "Re-inspection discarded the missing file");
	await other.reveal(dropped);
	const otherControl = action(dropped, "Choose a file…");
	await tab.evaluate(`${otherControl}.focus(); flush()`);
	await other.wait(`${long}.textContent.includes('denied')`, "Delayed reply delivered");
	assert.ok(await tab.evaluate(`document.activeElement===${otherControl}`), "A late decision cannot take focus from another control");
	await rename(replace + ".moved", replace);
	await press(action(changed, "Check again"), "Revalidate a restored session image");
	await wait(`${restored}?.naturalWidth>0 && ${restored}.currentSrc!==oldImage`, "Do not reuse the spent image link");
	await other.manage();
	await tab.evaluate(`window.dropResponses=true`);
	await other.press(action(manager, "Take back access"), "Withdraw the independent session grant");
	await wait(`${changed}.textContent.includes('Access taken back')`, "Withdrawal persisted before reply");
	await tab.evaluate(`${otherControl}.focus(); flush()`);
	await other.wait(`${manager}?.textContent.includes('No active')`, "Delayed withdrawal delivered");
	assert.ok(await tab.evaluate(`document.activeElement===${otherControl}`), "A late withdrawal cannot take focus from another control");
	await other.choose(dropped, "outside-gallery", "original.png");
	await other.wait(allowOnce, "Approve with a dropped response");
	await tab.evaluate(`window.dropResponses=true`);
	await other.press(allowOnce, "Commit without receiving the URL");
	const lost = `${dropped}?.textContent.includes('Delivery can’t be confirmed') && !${dropped}.querySelector('button,img')`;
	await wait(lost, "An unseen receipt does not permit retry");
	await tab.reload();
	await other.wait(`(${dropped}?.scrollIntoView({block:'center'}), ${lost})`, "Consumed after a dropped reply and reload");
	console.log("Verified concurrent one-time claims, changed originals, fresh session retry, delayed replies without focus theft and lost one-time responses.");
	const secondRoot = join(server.home, "second-project");
	await mkdir(secondRoot);
	await cp(image, join(secondRoot, "second.png"));
	const conversation = results.find(record => record.empty).empty;
	const fixtureWorker = await server.client({ kind: "worker", session }, context);
	await fixtureWorker.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "spawn")
		.addAgent({ conversation, name: "Second folder", location: { machine, folder: secondRoot } }, ctx), context);
	const viewer = await person(server, { name: "Media viewer", in: [session], role: "viewer" }, context);
	const guest = await openReader(viewer, path);
	const visitor = controls(guest);
	await visitor.choose(long);
	await visitor.press(row("Start"), "Select an authorized Read folder");
	await visitor.wait(item("folder-1"), "Second Read root");
	assert.ok(await guest.evaluate(`!${item("root")} && ${item("folder-1")}.textContent.includes('second-project')`), "Read does not offer machine root");
	assert.ok(!await guest.evaluate(`!!${item("folder-2")}`), "Do not offer the ineligible uploads directory as a Read starting point");
	await visitor.press(item("folder-1"), "Use the other visible folder");
	await visitor.press(entry("second.png"), "Pick the permitted image");
	await visitor.press(allowOnce, "Another reader chooses independently");
	await visitor.wait(`${long}?.querySelector('img')?.naturalWidth>0`, "Viewer preview");
	assert.ok(await b.evaluate(`${long}.textContent.includes('denied') && !${long}.querySelector('img')`), "No cross-reader delivery or denial");
	const keep = (await server.host.registry(MachineConnections, context)).value;
	const at = await server.host.root(async ctx => reachMachine(await ctx.get(Things, {}), keep, session, machine, ctx), context);
	const canonical = at.env.canonicalPath.bind(at.env);
	let missing = false;
	const omitUploads = mock.method(at.env, "canonicalPath", async (path, ctx) => {
		if (path !== join(at.uploads, session)) return canonical(path, ctx);
		missing = true;
		throw new Error("Fixture uploads unavailable");
	});
	let noUploads;
	try {
		const newViewer = await person(server, { name: "Viewer without uploads", in: [session], role: "viewer" }, context);
		noUploads = await openReader(newViewer, path);
		await controls(noUploads).wait(`${long}?.querySelector('details:not([open]) summary')`, "Read access loaded without uploads");
		assert.ok(missing, "The original SDK lookup really omitted the uploads location");
	} finally { omitUploads.mock.restore(); }
	const third = controls(noUploads);
	await third.choose(long);
	await third.pick("Start", "folder-1");
	await third.press(entry("second.png"), "The final legitimate root remains selectable when Pi omits uploads");
	await third.wait(allowOnce, "A second Read root without uploads can be reviewed");
	await third.press(action(review, "Cancel"), "Discard the independent review");
	assert.deepEqual(noUploads.errors, []);
	await client.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "archive")
		.archiveAgent({ conversation, archived: true }, ctx), context);
	await visitor.wait(`${long}?.textContent.includes('One-time preview used') && !${long}.querySelector('img')`, "Losing only Files reach removes mounted media");
	await visitor.choose(changed, "viewer.png");
	await visitor.press(allowOnce, "Preview as a synthetic viewer");
	await visitor.wait(`${restored}?.naturalWidth>0`, "Visible before session access loss");
	await client.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: session }), "share")
		.unsetRole({ party: { kind: "person", person: viewer.person } }, ctx), context);
	await visitor.wait(`!${restored}`, "Viewer lost access to mounted media");
	assert.ok(await b.evaluate(`[...document.querySelectorAll('[data-transcript-markdown]')].every(el=>!el.textContent.includes('outside-gallery') && !el.textContent.includes('second-project') && !el.textContent.includes('http://'))`), "No private selections or file URLs in shared Markdown");
	for (const browser of [b, tab, guest]) assert.deepEqual(browser.errors, []);
	console.log("Verified actual viewer identity, selection across Read folders, live folder removal, session access loss and private shared Markdown.");
} finally {
	if (home === undefined) delete process.env.HOME;
	else process.env.HOME = home;
	for (const browser of extraBrowsers) await browser.close();
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
