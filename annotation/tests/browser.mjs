import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeThing, makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	person,
	TEST_MODEL_PROVIDER,
	targetPath,
} from "@earendil-works/pi-roam/v1/testing";

const scratch = await mkdtemp(join(process.cwd(), "tests", ".cite-browser-"));
const root = join(scratch, "annotations");
const providerPath = join(scratch, "faux");
const answer =
	"The pine tree is green.\n\nThe **pine tree** is green.\n\n- First branch\n- Second branch\n- Third branch";
try {
	for (const name of await readdir("."))
		if (["plugin.json", "package.json", "conversation", "backend"].includes(name) || /\.(tsx?|css)$/.test(name))
			await cp(name, join(root, name), { recursive: true });
	const manifest = join(root, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	// Only instrument the temporary test model. Its side answer depends on the actual request, not the UI label.
	await cp(TEST_MODEL_PROVIDER, providerPath, { recursive: true });
	for (const f of ["contract.ts", "server.ts", "plugin.json"]) {
		const file = join(providerPath, f);
		await writeFile(
			file,
			(await readFile(file, "utf8")).replaceAll("pi.test-model-provider", "son.test-annotations"),
		);
	}
	const config = join(providerPath, "plugin.json");
	await writeFile(
		config,
		JSON.stringify({ ...JSON.parse(await readFile(config, "utf8")), version: "0.1.0", default: "on" }),
	);
	const { Library } = await import(join(root, "contract.ts"));
	const { FauxModelProvider } = await import(join(providerPath, "contract.ts"));
	const w = join(providerPath, "worker.ts");
	const src = await readFile(w, "utf8");
	const line = 'faux.setResponses([answerOf(script[Math.min(answered, script.length - 1)] ?? "ok")]);';
	assert(src.includes(line));
	await writeFile(
		w,
		src.replace(
			line,
			`const prompt=JSON.stringify(context.messages);
 const side=prompt.includes('<main-context>');
 const clean=prompt.includes('parent-owl') && prompt.includes('Third branch') && prompt.includes('What about /btw?') && !prompt.includes('<excerpt>') && !prompt.includes('Private note') && !prompt.includes('Test 2') && !prompt.includes('Main only') && !prompt.includes('Keep this text.');
 const citation=prompt.includes('Quoted passage') && prompt.includes('Second branch') && prompt.includes('Private note') && prompt.includes('Test 2 updated') && prompt.includes('Final edit');
 const link=prompt.match(/read_side_chat id=([a-f0-9-]+) through=([a-f0-9-]+)/);
 const probe=prompt.match(/fixture-check ([a-f0-9-]+) ([a-f0-9-]+)/);
 const tool=context.messages.findLast(m=>m.role==='toolResult' && m.toolName==='read_side_chat');
 const text=JSON.stringify(tool);
 const safe=tool&&text.includes('The owl knows the side answer.')&&!text.includes('Stop this followup')&&!text.includes('private followup')&&!text.includes('parent-owl');
 const firstRead=tool&&text.includes('Side chat unavailable');
 if(!side&&probe&&!tool&&context.messages.some(m=>m.role==='system'&&m.toolsAdded?.some(t=>t.name==='read_side_chat'))){
  faux.setResponses([fauxAssistantMessage([fauxToolCall('read_side_chat',{id:probe[1],through:probe[2]})],{stopReason:'toolUse'})]);
  return faux.provider.streamSimple(model,context,options);
 }
 if(!side && citation && link && firstRead && context.messages.filter(m=>m.role==='toolResult').length===1 && !prompt.includes('The owl knows the side answer.')){
  faux.setResponses([fauxAssistantMessage([fauxToolCall('read_side_chat',{id:link[1],through:link[2]})],{stopReason:'toolUse'})]);
  return faux.provider.streamSimple(model,context,options);
 }
 faux.setResponses([async ()=>{
 if(side)await new Promise(resolve=>setTimeout(resolve,650));
 if(side&&prompt.includes('private followup'))return answerOf(clean&&prompt.includes('Fresh marker')?'Fresh context confirmed':'Wrong context');
 if(side&&prompt.includes('<excerpt>'))return answerOf('Second discussion.');
 if(!side&&probe&&!citation)return answerOf(firstRead?'Fresh marker':'Probe failed');
 return answerOf(side ? clean ? 'The owl knows the side answer.' : 'Unexpected context' : answered ? citation && safe ? 'Main delivered' : 'Bad main' : script[0]);
 }]);`,
		),
	);
	const t = await openPage(
		{ plugins: [root, providerPath], as: owner, viewport: { ...DESKTOP, width: 1450, height: 900 }, idleMs: 30000 },
		context,
	);
	const { server, browser: b } = t;
	const wait = async (expr) => {
		for (let i = 0; i < 160; i++) {
			if (await b.evaluate(`Boolean(${expr})`)) return;
			await new Promise((r) => setTimeout(r, 55));
		}
		throw Error(`Missing: ${expr}`);
	};
	const has = (selector) => wait(`document.querySelector(${JSON.stringify(selector)})`);
	const shot = async (name) => {
		if (process.env.CITE_SHOTS) await b.screenshot(join(process.env.CITE_SHOTS, `${name}.png`));
	};
	try {
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const { thing: provider } = await server.host.root(
			async (ctx) =>
				makeThing(
					await ctx.get(Things, {}),
					FauxModelProvider,
					{
						workspace: pi,
						name: "Faux",
						by: { kind: "person", person: t.as.person },
						input: { script: [answer] },
					},
					ctx,
				),
			context,
		);
		const { workspace: session } = await server.host.root(
			async (ctx) =>
				makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Forest notes",
						by: { kind: "person", person: t.as.person },
						input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
					},
					ctx,
				),
			context,
		);
		const client = await server.client(t.as, context);
		const addr = { session, conversation: "1" };
		await client.root(
			async (ctx) =>
				withTicks(await ctx.get(AgentConversation, addr), "send").submit(
					{ parts: ["Remember parent-owl."], requestId: uuidv7(), whenBusy: "followUp" },
					ctx,
				),
			context,
		);
		await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
		await has("[data-transcript-answer-foot]");
		const select = async (selector) => {
			await b.evaluate(
				`(()=>{const s=getSelection(),r=document.createRange(),a=document.querySelector('[data-transcript-answer=final]');r.selectNodeContents(a.querySelector('${selector}'));s.removeAllRanges();s.addRange(r)})()`,
			);
			await has("[data-cite-action]");
		};
		const labels = () =>
			b.evaluate(`Array.from(document.querySelectorAll('[data-composer] [data-citation]'),x=>x.textContent.trim())`);
		const cite = async (what, note) => {
			await select(what);
			await shot(note === "Test 2" ? "04-second-selection" : "01-selection");
			await b.click("[data-cite-action]");
			await has("[data-note]");
			await has("[data-composer] [data-citation]");
			assert(await b.evaluate('document.activeElement.matches("[data-note]")'));
			await shot(note === "Test 2" ? "04-second-preview" : "02-comment");
			await b.type("[data-note]", note);
			await b.enter();
			await wait('!document.querySelector("[data-note]")');
		};
		// Exercise real pointer selection and cancellation with a pre-existing draft.
		await b.type("[data-message]", "Keep this text.");
		const { x, y, right } = await b.evaluate(
			`(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('[data-transcript-answer=final] p'));const {x,y,width,height}=r.getBoundingClientRect();return {x:x+1,y:y+height/2,right:x+width-1}})()`,
		);
		const mouse = (type, x, buttons) =>
			b.call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
		await mouse("mousePressed", x, 1);
		await mouse("mouseMoved", right, 1);
		await b.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
		assert.equal(await b.evaluate(`!!document.querySelector('[data-cite-action]')`), false);
		await mouse("mouseReleased", right, 0);
		await has("[data-cite-action]");
		assert.match(await b.evaluate("getSelection().toString()"), /pine tree/);
		await b.click("[data-cite-action]");
		await has("[data-note]");
		await b.escape();
		await wait(`!document.querySelector('[data-note]')`);
		assert.equal(await b.evaluate(`document.querySelector('[data-message]').textContent`), "Keep this text.");
		await cite("p:nth-of-type(2)", "Private note");
		assert.deepEqual(await labels(), ["Private note"]);
		await shot("03-saved");
		await cite("ul", "Test 2");
		await shot("05-two");
		const expected = ["Private note", "Test 2"];
		assert.deepEqual(await labels(), expected);
		assert(await b.evaluate('document.activeElement.matches("[data-message]")'));
		await b.call("Input.insertText", { text: "Main only" });
		await wait(`document.querySelector('[data-message]').textContent.includes('Main only')`);

		const highlighted = () =>
			b.evaluate(
				`(()=>{const r=Array.from(CSS.highlights.get('son-citation')??[])[0];return [r?.toString(),r?.startContainer.parentElement.closest('p')===document.querySelectorAll('[data-transcript-answer=final] p')[1]]})()`,
			);
		await b.click("[data-citation] button");
		await wait('CSS.highlights.has("son-citation")');
		assert.deepEqual(await highlighted(), ["The pine tree is green.", true]);
		await b.click('[data-citation][data-label="Test 2"] button');
		await wait(`Array.from(CSS.highlights.get('son-citation')??[])[0]?.toString().includes('Third branch')`);
		assert.match((await highlighted())[0], /First branch.*Third branch/s);
		await shot("06-highlight");
		await select("p");
		await shot("07-side-action");
		await b.click("[data-ask-side]");
		await has("[data-side-quote]");
		await shot("08-split");
		assert(
			await b.evaluate(
				`document.querySelector('[data-composer]').getBoundingClientRect().right <= document.querySelector('[data-side]').getBoundingClientRect().left`,
			),
		);
		assert.deepEqual(await labels(), expected);
		await b.click("[data-side-quote]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await wait('!document.querySelector("[data-side-quote]")');
		await wait(`document.querySelector('[data-side]').innerText.includes('Forest notes')`);
		await shot("09-remove");
		await b.type("[data-side] textarea", "What about /btw?");
		await b.enter();
		await wait(`document.querySelector('[data-side]').innerText.includes('Stop')`);
		assert.equal(await b.evaluate(`document.querySelector('[data-side] textarea').value`), "");
		await shot("10-send");
		await wait(`document.querySelector('[data-side] output')?.textContent.includes('Read Forest notes')`);
		await shot("11-parent");
		await wait(`document.querySelector('[data-side]').innerText.includes('The owl knows the side answer.')`);
		assert.equal(await b.evaluate(`document.querySelector('[data-side] textarea').value`), "");
		assert.deepEqual(await labels(), expected);
		assert.equal(
			await b.evaluate(`document.querySelector('[data-transcript]').innerText.includes('What about /btw?')`),
			false,
		);
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-transcript-answer=final]').length`), 1);
		await shot("12-answer");
		const library = (fn, conversation = "1") =>
			client.root(
				async (ctx) => fn(withTicks(await ctx.get(Library, { session, conversation }), "send"), ctx),
				context,
			);
		const saved = () => library((l, c) => l.list({}, c));
		const [item] = await saved();
		assert.equal(item.title, "What about /btw?");
		const opened = await library((l, c) => l.read({ id: item.id }, c));
		assert.equal(opened.length, 1);
		assert.equal(opened[0].answer, "The owl knows the side answer.");
		assert.equal(opened[0].quote, undefined);
		assert.deepEqual(await library((l, c) => l.read({ id: item.id }, c), "2"), []);
		assert.equal(await library((l, c) => l.remove({ id: item.id, expected: 0 }, c)), "stale");
		const peer = await server.client(await person(server, { name: "Editor", in: [session] }, context), context);
		await peer.root(async (ctx) => {
			const api = withTicks(await ctx.get(Library, addr), "send");
			assert.deepEqual(await api.list({}, ctx), []);
			assert.deepEqual(await api.read({ id: item.id }, ctx), []);
			assert.equal(await api.remove({ id: item.id, expected: 1 }, ctx), "stale");
		}, context);
		console.log("PASS: second authorized session editor cannot read or delete another person's side history");
		console.log("PASS: private worker history, wrong conversation, stale delete");
		console.log(
			"PASS: two native draft chips, exact paragraph and list highlights, quote deletion, real parent context, isolated send and reply",
		);
		assert(await b.evaluate(`document.querySelector('[data-message]').textContent.includes('Main only')`));
		await b.type("[data-side] textarea", "Stop this followup");
		await b.enter();
		await wait(`document.querySelector('[data-side]').innerText.includes('Stop')`);
		await b.click("[data-side] button[data-stop]");
		await wait(`document.querySelector('[data-side] textarea').value==='Stop this followup'`);
		await select("ul");
		await b.click("[data-ask-side]");
		await has("[data-side] [data-side-quote]");
		await b.click('[data-side] button[aria-label="Close side chat"]');
		await wait(`document.querySelector('[data-side] textarea')?.value==='Stop this followup'`);
		await b.click("[data-side] button[data-add]");
		await has("[data-composer] [data-side-link]");
		await b.click("[data-side] button[data-add]");
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-composer] [data-side-link]').length`), 1);
		assert.equal(
			await b.evaluate(`document.querySelector('[data-composer] [data-side-link]').textContent.trim()`),
			"What about /btw?",
		);
		assert(!(await b.evaluate(`document.querySelector('[data-message]').textContent.includes('The owl knows')`)));
		await shot("13-link");
		assert.deepEqual(await labels(), expected);
		await b.click('button[aria-label="Close side chat"]');
		await wait(`!document.querySelector('[data-side]')`);
		await b.reload();
		await has("[data-composer] [data-side-link] button");
		await b.click("[data-composer] [data-side-link] button");
		await wait(`document.querySelector('[data-side]')?.innerText.includes('The owl knows')`);
		await shot("14-reopen");
		await client.root(
			async (ctx) =>
				withTicks(await ctx.get(AgentConversation, addr), "send").submit(
					{ parts: [`fixture-check ${item.id} ${opened[0].id}`], requestId: uuidv7(), whenBusy: "followUp" },
					ctx,
				),
			context,
		);
		await wait(`document.querySelector('[data-transcript]').innerText.includes('Fresh marker')`);
		console.log("PASS: an actual tool call with correct IDs but no committed mention cannot read the draft");
		await b.type("[data-side] textarea", "private followup");
		await b.enter();
		await wait(
			`document.querySelector('[data-side]')?.innerText.includes('Fresh context confirmed')&&!document.querySelector('[data-stop]')`,
		);
		await b.click('[data-side] [aria-label="Close side chat"]');
		await select("p");
		await b.click("[data-cite-action]");
		await has("[data-note]");
		await b.escape();
		await wait(`!document.querySelector('[data-note]')`);
		assert.deepEqual(await labels(), expected);
		await b.click('button[aria-label="Edit Test 2"]');
		await has("[data-note]");
		assert(await b.evaluate(`document.activeElement.matches('[data-note]')`), "edit did not focus note");
		await b.call("Input.insertText", { text: " updated" });
		await b.enter();
		await wait(`document.querySelector('[data-citation][data-label="Test 2 updated"]')`);
		await b.reload();
		await has('[data-citation][data-label="Test 2 updated"]');
		await has("[data-transcript-answer-foot]");
		await b.click("[data-citation] button");
		await wait(`CSS.highlights.has('son-citation')`);
		assert.deepEqual(await highlighted(), ["The pine tree is green.", true]);
		console.log("PASS: stop, restore unsent question, add to draft, cancel, edit and reload");
		await select("p");
		await b.click("[data-cite-action]");
		await has("[data-note]");
		await b.type("[data-note]", "Final edit");
		await b.click('[title="Send the whole main draft"]');
		await wait(`document.querySelector('[data-transcript]').innerText.includes('Main delivered')`);
		assert.deepEqual(await labels(), []);
		console.log(
			"PASS: fresh parent on followup and explicit Send with real read_side_chat invocation, no pasted reply or future turns",
		);
		await has("[data-transcript] [data-side-link] button");
		await b.click("[data-transcript] [data-side-link] button");
		await wait(`document.querySelector('[data-side]')?.innerText.includes('Fresh context confirmed')`);
		await b.click('[data-side] [aria-label="Close side chat"]');
		await select("p");
		await b.click("[data-ask-side]");
		await has("[data-side-quote]");
		await b.type("[data-side] textarea", "What about /btw?");
		await b.enter();
		await wait(`document.querySelector('[data-side]')?.innerText.includes('Second discussion.')`);
		await b.click('[data-side] [aria-label="Close side chat"]');
		await b.reload();
		await has('[aria-label="Side chats"]');
		const all = await saved();
		assert.equal(all.length, 2);
		assert.equal(all[0].title, all[1].title);
		const other = all.find((t) => t.id !== item.id);
		await b.click('[aria-label="Side chats"]');
		await has(`[data-thread="${other.id}"]`);
		await shot("15-history");
		assert(
			await b.evaluate(
				`document.querySelector('[data-thread="${other.id}"]').textContent.includes('Second discussion.')`,
			),
		);
		await b.click(`[data-thread="${other.id}"]`);
		await wait(`document.querySelector('[data-side]')?.innerText.includes('Second discussion.')`);
		assert(!(await b.evaluate(`document.querySelector('[data-side]').innerText.includes('The owl knows')`)));
		await b.click("[data-side] [data-add]");
		await has("[data-composer] [data-side-link]");
		await b.type("[data-side] textarea", "Update my link");
		await b.enter();
		await wait(
			`document.querySelectorAll('[data-side] [role=log] p').length>=2&&!document.querySelector('[data-stop]')`,
		);
		await b.click("[data-side] [data-add]");
		assert.equal(await b.evaluate(`document.querySelectorAll('[data-composer] [data-side-link]').length`), 1);
		await b.click('[data-side] [aria-label="Close side chat"]');
		await b.evaluate(
			`(()=>{const node=document.querySelector('[data-message]'); node.focus();const r=document.createRange();r.selectNodeContents(node);const sel=getSelection();sel.removeAllRanges();sel.addRange(r)})()`,
		);
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "Backspace",
			code: "Backspace",
			windowsVirtualKeyCode: 8,
		});
		await wait(`!document.querySelector('[data-composer] [data-side-link]')`);
		assert.equal((await saved()).length, 2);
		console.log("PASS: sent link reopens, reattachment leaves one chip, removing the chip keeps history");
		console.log("PASS: an unlinked chat survives reload and opens by ID next to an identically titled one");
		await b.size(PHONE);
		await b.reload();
		await has('[aria-label="Side chats"]');
		const tap = async (selector) => {
			await has(selector);
			const { x, y } = await b.evaluate(
				`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`,
			);
			await b.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
			await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		};
		await tap('[aria-label="Side chats"]');
		await tap(`[data-thread="${other.id}"]`);
		await has("[data-side] [data-add]");
		await shot("16-phone");
		await tap("[data-side] [data-add]");
		await wait(`!document.querySelector('[data-side]')&&document.querySelector('[data-composer] [data-side-link]')`);
		await shot("17-phone-link");
		await tap("[data-composer] [data-side-link] button");
		await has('[data-side] [aria-label="Delete side chat"]');
		await tap('[data-side] [aria-label="Delete side chat"]');
		await tap('[data-side] [role="alert"] button:first-of-type');
		assert.equal((await saved()).length, 2);
		await tap('[data-side] [aria-label="Delete side chat"]');
		await tap('[data-side] [role="alert"] button:last-of-type');
		await wait(`!document.querySelector('[data-side]')&&!document.querySelector('[data-composer] [data-side-link]')`);
		assert.deepEqual(
			(await saved()).map((t) => t.id),
			[item.id],
		);
		console.log("PASS: phone touch history, add and return, reopen, cancel deletion, delete only the selected chat");
		assert.deepEqual(b.errors, []);
		assert.deepEqual(server.errors, []);
		const restarted = await server.restart(context);
		try {
			const fresh = await restarted.client(t.as, context);
			await fresh.root(async (ctx) => {
				const api = withTicks(await ctx.get(Library, addr), "send");
				const rows = await api.list({}, ctx);
				assert.deepEqual(
					rows.map((r) => r.id),
					[item.id],
				);
				const saved = await api.read({ id: item.id }, ctx);
				assert.equal(saved.at(-1).answer, "Fresh context confirmed");
				assert.deepEqual(await api.read({ id: other.id }, ctx), []);
			}, context);
			console.log("PASS: session worker and server restart recover saved turns but not deleted chats");
		} finally {
			await restarted.close(context);
		}
	} catch (e) {
		console.error(
			await b.evaluate("document.body.innerText.slice(-1200)").catch(() => ""),
			b.errors.slice(0, 3),
			server.errors.slice(0, 2),
		);
		await shot("failure");
		throw e;
	} finally {
		await t.close(context);
	}
} finally {
	await rm(scratch, { recursive: true, force: true });
}
