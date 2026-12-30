// Real Chromium, real native Pi requests and a scripted model. Writes only fixture files in a temporary directory.
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { BACKGROUND_CONTEXT as context, Request, RequestInbox, SIGN_IN_STORAGE, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, Browser, callAnswer, DESKTOP, ids, openPage, owner, person, PHONE, targetPath, TEST_MODEL_PROVIDER, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "genui-approval-e2e-"));
const plugin = join(root, "genui");
const fixture = join(root, "fixture");
const output = join(root, "executions.jsonl");
const effects = async () => (await readFile(output, "utf8")).split("\n").filter(Boolean).map(JSON.parse);
let t;
try {
	await cp(process.cwd(), plugin, { recursive: true, filter: (path) =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/u.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	await mkdir(fixture);
	await writeFile(output, "");
	await writeFile(join(fixture, "plugin.json"), JSON.stringify({ name: "test.approval-target", version: "1.0.0", title: "Approval fixture", description: "Local test fixture", default: "on", requires: ["pi.harness"] }));
	await writeFile(join(fixture, "worker.ts"), `
import { appendFile } from "node:fs/promises";
import { defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
export default defineFacet((_host, self) => self.contribute(HarnessPlugins, [defineExtension({
  name: "test.approval-target.fixture", tools: [defineTool({name: "fixture__post", direct: true,
    description: "Record a test fixture", parameters: obj({target: str()}),
    async execute(args) { await appendFile(${JSON.stringify(output)}, JSON.stringify(args) + "\\n");
      return {output: [{type: "text", text: "fixture recorded"}]}; }
  })]
})]));
`);
	t = await openPage({ plugins: [plugin, fixture, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, idleMs: 30_000 }, context);
	const { browser: b, server, as } = t;
	const client = await server.client(as, context);
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const wait = async (expression, page = b, deadline = Infinity) => {
		for (let i = 0; i < 170 && Date.now() < deadline; ++i) {
			if (await page.evaluate(`Boolean(${expression})`)) return;
			await new Promise(resolve => setTimeout(resolve, 90));
		}
		throw new Error(`Timed out: ${expression}`);
	};
	const button = label => `[...document.querySelectorAll('button')].find(el => el.textContent.trim() === ${JSON.stringify(label)})`;
	const seen = text => `document.body.innerText.includes(${JSON.stringify(text)})`;
	async function click(label) {
		const expr = button(label);
		await wait(`${expr} && !${expr}.disabled`);
		await b.evaluate(`${expr}.setAttribute('data-test-click', '')`);
		await b.click('[data-test-click]');
	}
	// A first-layout resize can repin a transcript between scrollIntoView and
	// touchStart. Scroll as a reader and sample the touch point after it settles.
	async function choiceTouchPoint(choice, deadline) {
		const move = await b.evaluate(`new Promise(resolve => {
			const label = ${choice}, scroller = label.closest('[data-transcript-scroller]');
			if (!scroller) return resolve(null);
			const end = performance.now() + ${Math.max(0, deadline - Date.now())};
			let previous;
			function frame() {
				if (performance.now() >= end) return resolve(null);
				const rect = label.getBoundingClientRect(), port = scroller.getBoundingClientRect();
				const top = Math.max(0, port.top), bottom = Math.min(innerHeight, port.bottom);
				const x = (Math.max(0, port.left) + Math.min(innerWidth, port.right)) / 2, y = (top + bottom) / 2;
				const hit = top < bottom && scroller.contains(document.elementFromPoint(x, y));
				const geometry = [x, y, top, bottom, rect.y, rect.height, scroller.scrollTop, scroller.scrollHeight].join('/');
				if (hit && geometry === previous) {
					const start = scroller.scrollTop, maxScroll = scroller.scrollHeight - scroller.clientHeight;
					const want = Math.round(rect.top + rect.height / 2 - y);
					return resolve({ x, y, start, deltaY: Math.max(-start, Math.min(want, maxScroll - start)) });
				}
				previous = hit ? geometry : undefined;
				requestAnimationFrame(frame);
			}
			requestAnimationFrame(frame);
		})`);
		assert.ok(move, "The wheel point is visible inside the transcript");
		const { x, y, deltaY, start } = move;
		if (deltaY !== 0)
			await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY });
		return b.evaluate(`new Promise(resolve => {
			const label = ${choice}, scroller = label.closest('[data-transcript-scroller]');
			const end = performance.now() + ${Math.max(0, deadline - Date.now())};
			let previous;
			function frame() {
				if (performance.now() >= end) return resolve(null);
				const rect = label.getBoundingClientRect(), x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
				const hit = label.contains(document.elementFromPoint(x, y));
				const top = scroller.scrollTop;
				const geometry = [x, y, rect.width, rect.height, top].join('/');
				const ready = hit && (${deltaY} === 0 || top !== ${start});
				if (ready && geometry === previous) return resolve({ x, y });
				previous = ready ? geometry : undefined;
				requestAnimationFrame(frame);
			}
			requestAnimationFrame(frame);
		})`);
	}
	async function session(name, viewport, script, beforeSend) {
		const provider = await testModelProvider(server, { workspace: pi, by: as, name, script }, context);
		const { workspace: session } = await server.host.root(async ctx => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi, name, by: { kind: "person", person: as.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx), context);
		const addr = { session, conversation: "1" };
		const send = (text) => client.root(async ctx => withTicks(await ctx.get(AgentConversation, addr), "send").submit({
			parts: [text], whenBusy: "followUp", requestId: uuidv7(),
		}, ctx), context);
		await b.size(viewport);
		await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
		await beforeSend?.(session);
		await send("Start fixture.");
		return { addr, send };
	}
	const genuine = "Approve & proceed";
	const action = (id) => callAnswer("son__genui__approve_action", {
		tool: "fixture__post", argumentsJson: JSON.stringify({ target: id }),
		action: `Record ${id}`, scope: "Isolated fixture account only", consequences: "Appends one row to a temporary file",
	});
	const inbox = () => client.root(async ctx => (await (await ctx.get(RequestInbox, {})).actionablePage({ limit: 10 }, ctx)).rows, context);
	const answer = (who, request) => who.root(async ctx => withTicks(await ctx.get(Request, { request }), "respond").answer({ answer: { decision: "approve" } }, ctx), context);
	for (const [viewport, label] of [[DESKTOP, "Desktop"], [PHONE, "Mobile"]]) {
		const title = `${label} choice`;
		const question = { kind: "decision", title, questions: [{ id: "Q1", prompt: "Which authorized report format?",
			intent: "implementation", sensitive: true, recommended: "Table", reason: "Exact values", options: [
				{ label: "Table", detail: "Keep each value in a row so reviewers can compare the exact numbers on a phone." },
				{ label: "Chart", detail: "Compare the overall pattern, with a written explanation below it." },
			] }] };
		const { addr } = await session(title, viewport.phone ? { ...viewport, width: 320, height: 585 } : viewport,
			["Review the report format below.\n\n```genui\n" + JSON.stringify(question) + "\n```", "Choice used without another question."]);
		const card = `document.querySelector('dialog[aria-label="${title}"]')`;
		await wait(card);
		assert.equal(await b.evaluate(`${card}.querySelectorAll('input:checked').length`), 0);
		assert.equal(await b.evaluate(`${card}.querySelector('[aria-label="Round summary"]') !== null`), false,
			"Standalone sensitive decisions must not use a sticky multi-question review bar");
		assert.ok(await b.evaluate(`${button("Send reply")}?.disabled`), "No recommendation is selected for a sensitive decision");
		const radio = `${card}.querySelector('label:has(input[value="Table"])')`;
		const choiceDeadline = viewport.phone ? Date.now() + 170 * 90 : Infinity;
		if (viewport.phone) {
			const point = await choiceTouchPoint(radio, choiceDeadline);
			assert.ok(point, "Choice is touchable and not behind the composer controls");
			await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
			await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		} else await b.evaluate(`${radio}.click()`);
		await wait(`${radio}.querySelector('input').checked`, b, choiceDeadline);
		const preview = `${card}.querySelector('[role="group"] pre')`;
		assert.equal(await b.evaluate(`${preview}.textContent`), `${title}\nQ1: Table (implementation choice within existing authorization)`);
		assert.equal(await b.evaluate(`!!((${radio}.compareDocumentPosition(${button("Send reply")})) & Node.DOCUMENT_POSITION_FOLLOWING)`), true);
		assert.deepEqual(await effects(), label === "Desktop" ? [] : [{ target: "Desktop-approved" }]);
		await click("Send reply");
		await wait(seen("Choice used without another question."));
		const transcript = await client.root(async ctx => withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 12, order: "ascending" }, ctx), context);
		assert.equal(transcript.items.filter(item => item.model?.[0]?.role === "user" && JSON.stringify(item).includes("Q1: Table (implementation choice within existing authorization)")).length, 1);
		console.log(`${label}: deliberate in-scope choice sent once`);

		const id = `${label}-approved`;
		const approved = await session(id, viewport, [action(id), "Action call completed."]);
		await wait(button(genuine));
		const { request } = (await inbox())[0];
		assert.deepEqual(await effects(), label === "Desktop" ? [] : [{ target: "Desktop-approved" }]);
		for (const value of [`Record ${id}`, "Isolated fixture account only", "Appends one row to a temporary file", `"target": "${id}"`])
			assert.equal(await b.evaluate(seen(value)), true);
		assert.equal(await b.evaluate(`document.querySelector('[aria-label="Action details"]').scrollWidth <= document.querySelector('[aria-label="Action details"]').clientWidth + 1`), true);
		// A participant may see the conversation, but cannot approve as an Admin.
		const participant = await person(server, { name: `${label} participant`, in: [approved.addr.session], role: "participant" }, context);
		await assert.rejects(answer(await server.client(participant, context), request));
		await wait(button(genuine));
		assert.equal(await b.evaluate(`document.querySelector('[aria-label="Action details"]').querySelectorAll('input').length`), 0);
		if (viewport.phone) {
			await b.evaluate(`${button(genuine)}.setAttribute('data-test-approve', ''); ${button(genuine)}.scrollIntoView({block:'center'})`);
			const { x, y, width, height } = await b.box('[data-test-approve]');
			for (let i = 0; i < 2; i++) {
				await b.call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x + width / 2, y: y + height / 2 }] });
				await b.call('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
			}
		} else {
			await b.evaluate(`(() => { const el = ${button(genuine)}; el.click(); el.click(); })()`);
		}
		await wait(seen("Action call completed."));
		assert.equal((await effects()).filter(row => row.target === id).length, 1);
		await assert.rejects(answer(client, request), /settled|closed|open/i);
		await b.reload();
		await wait(seen("Action call completed."));
		assert.equal(await b.evaluate(`!${button(genuine)}`), true);
		assert.equal((await effects()).filter(row => row.target === id).length, 1);
		console.log(`${label}: scoped approval, denied non-Admin, double tap, stale receipt and reload`);
	}

	// The short phone layout that prompted the fix: long choices, discussion
	// only, inside a real transcript above the host composer and dock.
	{
		const title = "Sharing preference";
		const question = { kind: "decision", title, questions: [{ id: "Q1", prompt: "Who should be able to install?", sensitive: true,
			options: [{ label: "Anyone — public plugin only", detail: "Prepare a standalone release and keep the existing repository private." },
				{ label: "Invited people — private", detail: "Only collaborators with repository access can install it." }] }] };
		await b.colorScheme("dark");
		const { addr } = await session(title, { ...PHONE, width: 375, height: 617 }, [
			"Nothing has been published. This is a discussion only.\n\n```genui\n" + JSON.stringify(question) + "\n```", "Discussion received.",
		]);
		const card = `document.querySelector('dialog[aria-label="${title}"]')`;
		await wait(card);
		assert.ok(await b.evaluate(`${card}.innerText.includes('Choose explicitly. This is a discussion reply, not permission to act.')`));
		assert.equal(await b.evaluate(`${card}.querySelectorAll('[aria-label="Round summary"]').length`), 0);
		const second = `${card}.querySelector('label:has(input[value="Invited people — private"])')`;
		const choiceDeadline = Date.now() + 170 * 90;
		const point = await choiceTouchPoint(second, choiceDeadline);
		assert.ok(point);
		const { data } = await b.call("Page.captureScreenshot");
		await writeFile("dist/sensitive-phone.png", Buffer.from(data, "base64"));
		await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
		await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await wait(`${second}.querySelector('input').checked`, b, choiceDeadline);
		const exact = `${title}\nQ1: Invited people — private (discussion only, not authorization)`;
		assert.equal(await b.evaluate(`${card}.querySelector('[role="group"] pre').textContent`), exact);
		const entries = () => client.root(async ctx => withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 12, order: "ascending" }, ctx), context);
		const received = items => items.filter(item => item.model?.[0]?.role === "user" && item.model[0].content.some(part => part.text === exact));
		assert.equal(received((await entries()).items).length, 0, "Touching a choice does not submit");
		assert.equal((await inbox()).length, 0, "A discussion reply is not an approval request");
		await click("Send reply");
		await wait(seen("Discussion received."));
		assert.equal(received((await entries()).items).length, 1);
		console.log("Short dark phone: choices clear of dock, exact discussion preview, no approval request, sent once.");
	}

	for (const [response, label, viewport] of [["Reject", "reject", PHONE], ["Decide later", "defer", DESKTOP], ["Discuss only", "discuss", PHONE]]) {
		await session(label, viewport, [action(label), `Finished ${label} without execution.`]);
		await wait(button(genuine));
		await click(response);
		await wait(seen(`Finished ${label} without execution.`));
		assert.equal((await effects()).filter(row => row.target === label).length, 0);
		assert.equal((await inbox()).length, 0);
		console.log(`Verified ${response}: no action`);
	}
	// A real second signed-in page loses Admin while disconnected. The stale
	// control and a direct API response under that identity must both fail.
	let delegate;
	const stale = await session("stale role", DESKTOP, [action("stale-role"), "Verified reconnected action."], async (workspace) => {
		delegate = await person(server, { name: "Approval delegate", in: [workspace], role: "admin" }, context);
	});
	await wait(button(genuine));
	const { request: staleRequest } = (await inbox())[0];
	const delegateClient = await server.client(delegate, context);
	const signIn = await server.host.root(async ctx => (await ctx.get(SignIns, {})).issue({
		person: delegate.person, name: delegate.name, provider: "test", subject: delegate.person, label: "delegate fixture", kind: "browser",
	}, ctx), context);
	const second = await Browser.start();
	try {
		await second.size(PHONE);
		await second.open(`${t.origin}/_pi-roam/signed-in`);
		await second.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(signIn.token)})`);
		await second.call("Page.addScriptToEvaluateOnNewDocument", { source: `{
			const NativeSocket = WebSocket;
			window.testSockets = [];
			window.WebSocket = class extends NativeSocket {
				constructor(...args) { super(...args); window.testSockets.push(this); }
			};
		}` });
		await second.open(t.origin + targetPath([pi, stale.addr.session], { kind: "workspace", workspace: stale.addr.session }));
		await wait(button(genuine), second);
		await second.evaluate(`void (window.staleApproval = ${button(genuine)})`);
		await second.call("Network.enable");
		const network = offline => second.call("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
		await network(true);
		await second.evaluate("window.testSockets.forEach(socket => socket.close())");
		await wait(`!(${button(genuine)})`, second);
		await client.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: stale.addr.session }), "share")
			.setRole({ party: { kind: "person", person: delegate.person }, role: "participant" }, ctx), context);
		await second.evaluate("staleApproval.click()");
		await assert.rejects(answer(delegateClient, staleRequest));
		await network(false);
		await wait(`(${seen("Record stale-role")} || ${seen("Waiting for one-time approval")}) && !(${button(genuine)})`, second);
		assert.equal((await effects()).filter(row => row.target === "stale-role").length, 0);
		await click(genuine);
		await wait(seen("Verified reconnected action."));
		await wait(seen("Verified reconnected action."), second);
		assert.deepEqual(second.errors.filter(e => !/reads "(?:models|providerName)" but never uses it/.test(e)), []);
		console.log("Verified offline stale card, role revocation, reconnect refresh and one authorized execution");
	} finally {
		await second.close();
	}
	assert.deepEqual(await effects(), [{ target: "Desktop-approved" }, { target: "Mobile-approved" }, { target: "stale-role" }]);
	// The current stock model picker warns about unused watches when changing
	// access as a session is open. These are not GenUI warnings.
	assert.deepEqual(b.errors.filter(e => !/reads "(?:models|providerName)" but never uses it/.test(e)), []);
	assert.deepEqual(server.errors, []);
} catch (error) {
	console.error("Page:", await t?.browser.text("body").catch(() => ""), t?.browser.errors, t?.server.errors);
	throw error;
} finally {
	await t?.close(context);
	await rm(root, { recursive: true, force: true });
}
