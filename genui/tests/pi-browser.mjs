// Standalone integration test. A fresh Pi with a scripted model, not the user's server.
import { mkdtemp, cp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import assert from "node:assert/strict";
import { parseArgs } from "node:util";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	openPage,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	owner,
	DESKTOP,
	PHONE,
	ids,
	targetPath,
} from "@earendil-works/pi-roam/v1/testing";
import { authored } from "./authored.mjs";
import { connectedReply, lessons } from "./connected-reply.mjs";
import { compactRound, followup, review } from "./compact-round.mjs";
// These cases each create their own session and can run without the earlier flows.
const isolated = new Map([
	["quiet-typing", async () => (await import("./analysis-browser.mjs")).quietTyping],
	["long-answers", async () => (await import("./long-answers.mjs")).longAnswers],
	["device-workflow", async () => (await import("./device-workflow.mjs")).deviceWorkflow],
	["inspection", async () => (await import("./native-interaction.mjs")).inspection],
	["monitoring", async () => (await import("./analysis-browser.mjs")).monitoring],
	["monitoring-conflict", async () => (await import("./analysis-browser.mjs")).monitoringConflict],
	["failed-reservation", async () => (await import("./analysis-browser.mjs")).failedReservation],
	["analysis-state", async () => (await import("./analysis-browser.mjs")).analysisState],
	["sensitive-conflicts", async () => (await import("./native-interaction.mjs")).sensitiveConflicts],
	["decision-parity", async () => (await import("./decision-parity.mjs")).decisionParity],
]);
const { values: { case: focus } } = parseArgs({ options: { case: { type: "string" } } });
if (focus !== undefined && !isolated.has(focus)) {
	throw new Error(`Unknown browser case: ${focus}. Choose ${[...isolated.keys()].join(" or ")}.`);
}
const fence = (spec) => "```genui\n" + JSON.stringify(spec) + "\n```";
const question = fence({
	kind: "decision",
	title: "Monthly report",
	questions: [
		{ id: "Q1", prompt: "Use the monthly report?", recommended: "Yes", options: [{ label: "Yes" }, { label: "No" }] },
	],
});
const mixed = [
	"Answer received.",
	"```mermaid\nflowchart LR\n A --> B\n```",
	fence({
		kind: "plan",
		title: "Launch",
		steps: [
			{ id: "A", title: "Schema" },
			{ id: "B", title: "API", dependsOn: ["A"] },
		],
	}),
	fence({
		kind: "research",
		title: "Evidence",
		findings: [{ id: "F1", claim: "Forecast", basis: "unknown", explanation: "No data yet.", sources: [] }],
	}),
	fence({
		kind: "analysis",
		title: "Costs",
		source: "Invoices",
		sourceKind: "query",
		asOf: "2026-01-01",
		columns: ["School", "Cost", "Status"],
		rows: [
			["Lake", 20, "Open"],
			["Hill", 30, "Closed"],
		],
	}),
	"```ts\nconst x = 1;\n```",
	'```ui\nCard("Classic", [Text("Legacy")])\n```',
].join("\n\n");
const root = await mkdtemp(join(tmpdir(), "genui-e2e-"));
try {
	await cp(process.cwd(), root, {
		recursive: true,
		filter: (path) =>
			!relative(process.cwd(), path) ||
			/^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/u.test(
				relative(process.cwd(), path).split("/")[0],
			),
	});
	const manifest = join(root, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	console.log("new isolated host");
	const t = await openPage(
		{ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP, idleMs: 30000 },
		context,
	);
	const { server, browser: b } = t;
	const wait = async (expression, page = b) => {
		for (let i = 0; i < 120; i++) {
			if (await page.evaluate(`Boolean(${expression})`)) return;
			await new Promise((r) => setTimeout(r, 80));
		}
		throw new Error(`Not found: ${expression}`);
	};
	const scoped = (title, label) =>
		b.evaluate(
			`Array.from(document.querySelectorAll('dialog[aria-label="${title}"] button,dialog[aria-label="${title}"] label')).find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`,
		);
	async function runFull(pi, client) {
		const provider = await testModelProvider(
			server,
			{
				workspace: pi,
				by: t.as,
				script: [
					"Should we use the monthly report?",
					`Proposed report.\n\n${question}`,
					mixed,
					`Revision received.\n\nPaying by lesson saves $200 at 40 lessons. Above 48 the pass costs less. Illustrative prices.\n\n${await authored(lessons)}`,
					"Lesson reply received.",
					`Lesson revision received.\n\n${await authored(review)}`,
					`Trends selected.\n\n${fence(followup)}`,
				],
			},
			context,
		);
		const { workspace: session } = await server.host.root(
			async (ctx) =>
				makeWorkspace(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "GenUI test",
						by: { kind: "person", person: t.as.person },
						input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
					},
					ctx,
				),
			context,
		);
		const addr = { session, conversation: "1" };
		console.log("test session ready");
		await client.root(
			async (ctx) =>
				withTicks(await ctx.get(AgentConversation, addr), "send").submit(
					{ parts: ["Ask me a question."], requestId: uuidv7(), whenBusy: "followUp" },
					ctx,
				),
			context,
		);
		console.log("faux model asked");
		await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
		await wait(`document.querySelector('dialog[aria-label="Monthly report"]')`);
		assert.equal(await b.evaluate(`document.body.innerText.includes('GenUI formatting correction only')`), false);
		console.log("Recovered a missing card and mounted native panel");
		const click = (label) =>
			b.evaluate(
				`Array.from(document.querySelectorAll('dialog button')).find(e=>e.textContent.trim()===${JSON.stringify(label)}).click()`,
			);
		const monthly = `document.querySelector('dialog[aria-label="Monthly report"]')`;
		assert.equal(
			await b.evaluate(`!!${monthly}.querySelector('[aria-label="Round summary"]')`),
			false,
		);
		await click("Expand");
		await wait(`document.querySelector('dialog:modal')`);
		await click("Back to chat");
		await wait(`!document.querySelector('dialog:modal')`);
		await b.type("[data-composer] [contenteditable=true]", "Draft unrelated to this card");
		await b.evaluate(
			`(() => {const button=Array.from(document.querySelectorAll('dialog button')).find(e=>e.textContent.trim()==='Send reply');button.click();button.click()})()`,
		);
		await wait(`document.body.innerText.includes('Answer received.')`);
		await wait(`${monthly}.querySelector('[role=status]')?.textContent.trim()==='Sent'`);
		assert.equal(await b.evaluate(`${monthly}.querySelector('pre')`), null, "Inline receipt starts compact");
		await click("View reply");
		assert.equal(await b.evaluate(`${monthly}.querySelector('[role=group] pre').textContent`), "Monthly report\nQ1: Yes");
		await click("Hide reply");
		assert.match(await b.text("[data-composer] [contenteditable=true]"), /Draft unrelated to this card/);
		const mixedDialog = `document.querySelector('dialog[aria-label="Combined reply"]')`;
		await wait(`${mixedDialog} && document.querySelector('iframe[title="Interactive GenUI card"]')?.getBoundingClientRect().height > 0`);
		for (const title of ["Launch", "Evidence", "Costs"]) {
			await wait(`${mixedDialog}.querySelector('section[aria-label="${title}"]')`);
		}
		const combined = `${mixedDialog}.closest('[data-transcript-answer="final"]')`;
		assert.equal(await b.evaluate(`[...${combined}.querySelectorAll('button')].filter(b=>b.innerText==='Send reply').length`), 1, "one submission per mixed answer");
		assert.match(await b.text("body"), /const x = 1/);
		await scoped("Combined reply", "Expand");
		await wait(`document.querySelector('dialog:modal')`);
		await b.evaluate(`(() => {
    const dialog=document.querySelector('dialog:modal');
    const settings=[...dialog.querySelectorAll('summary')].find(el=>el.textContent.startsWith('Pivot,'));
    settings.click();
    const selector=[...dialog.querySelectorAll('select')].find(el=>el.parentElement.textContent.startsWith('Pivot columns'));
    selector.value='Status'; selector.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
		await wait(`document.querySelector('dialog:modal [aria-label="Pivot table"]')?.innerText.includes('Closed')`);
		await scoped("Combined reply", "Back to chat");
		await wait(
			`document.querySelector('dialog[aria-label="Combined reply"] [aria-label="Pivot table"]') && !document.querySelector('[data-draft-unsynced]')`,
		);
		await scoped("Combined reply", "Verify");
		await wait(`document.body.innerText.includes('Please verify this claim.')`);
		await scoped("Combined reply", "Include A");
		await wait(`document.body.innerText.includes('Restore Schema')`);
		const mixedPreview = `${mixedDialog}.querySelector('[aria-label="Reply preview"]').textContent`;
		await wait(`${mixedPreview}.includes('Exclude A: Schema') && ${mixedPreview}.includes('Please verify this claim.')`);
		assert.equal(await b.evaluate(`${mixedPreview}.includes('Costs')`), false, "private pivot must stay private");
		assert.ok(await b.evaluate(`[...${mixedDialog}.querySelectorAll('button')].find(b=>b.innerText==='Send reply').disabled`));
		console.log("Verified mixed Pele, legacy UI, code, plan conflict, targeted verification and analysis expansion");
		// The mobile transcript scrolls as it virtualizes the mixed answer. Focus
		// by accessible name instead of racing a moving pointer target.
		const typeNote = async (name, text, scope = "") => {
			const selector = JSON.stringify(`${scope}textarea[aria-label="${name}"]`);
			await wait(`document.querySelector(${selector}) && !document.querySelector('[data-draft-unsynced]')`);
			assert.ok(
				await b.evaluate(`(() => {
      const area=document.querySelector(${selector});
      area.focus();area.setSelectionRange(area.value.length,area.value.length);
      return document.activeElement===area && document.execCommand('insertText',false,${JSON.stringify(text)});
    })()`),
			);
		};
		// A user scroll releases Pi's bottom pin. Merely writing scrollTop
		// races the virtual list moving back down after a resize or reload.
		const atTop = async (condition) => {
			await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", x: 180, y: 350, deltaX: 0, deltaY: -8000 });
			await wait(condition);
		};
		await b.size(PHONE);
		await atTop(`${monthly}?.innerText.includes('Revise')`);
		await scoped("Monthly report", "Revise reply");
		await atTop(`${monthly}?.innerText.includes('Send revised reply')`);
		await b.evaluate(`document.querySelector('dialog[aria-label="Monthly report"]').scrollIntoView({block:"start"})`);
		await scoped("Monthly report", "Add note");
		await typeNote("Note for Q1", "Use 2026");
		const reviewed = `${monthly}?.querySelector('textarea[aria-label="Reply to Pi"]')?.value`;
		const body = "Monthly report\nQ1: Yes\n  Note: Use 2026";
		await scoped("Monthly report", "Preview reply");
		assert.ok(await b.evaluate(`(() => {
			const preview = ${monthly}.querySelector('[role="group"] pre');
			return /Niphra Sans/i.test(getComputedStyle(preview).fontFamily) &&
				preview.getBoundingClientRect().top > [...${monthly}.querySelectorAll('button')]
					.find(button => button.textContent.trim() === 'Send revised reply').getBoundingClientRect().bottom;
		})()`), "Preview uses chat font and clears the action row");
		await scoped("Monthly report", "Edit reply");
		await wait(`${reviewed} === ${JSON.stringify(body)} && !document.querySelector('[data-draft-unsynced]')`);
		await b.reload();
		await wait(`document.querySelector('[data-transcript-answer="final"]')`);
		await atTop(`${monthly}?.querySelector('textarea[aria-label="Note for Q1"]')?.value === 'Use 2026'`);
		await scoped("Monthly report", "Preview reply");
		await scoped("Monthly report", "Edit reply");
		await wait(`${reviewed} === ${JSON.stringify(body)}`);
		await b.evaluate(`document.querySelector('dialog[aria-label="Monthly report"]').scrollIntoView({block:"start"})`);
		await typeNote("Reply to Pi", " Additional context");
		await wait(
			`!document.querySelector('[data-draft-unsynced]') && document.querySelector('textarea[aria-label="Reply to Pi"]').value.includes('Additional context')`,
		);
		await scoped("Monthly report", "Hide preview");
		await scoped("Monthly report", "Preview reply");
		await scoped("Monthly report", "Edit reply");
		const revised = body + " Additional context";
		await wait(`${reviewed} === ${JSON.stringify(revised)}`);
		await b.colorScheme("dark");
		await wait(`${reviewed} === ${JSON.stringify(revised)}`);
		await scoped("Monthly report", "Send revised reply");
		await wait(`${monthly}.querySelector('[role=status]')?.textContent.includes('Sent · Revision 1')`);
		await b.evaluate(`document.querySelector('dialog[aria-label="Combined reply"]').scrollIntoView({block:"end"})`);
		await wait(`document.body.innerText.includes('Revision received.')`);
		const entries = async () =>
			(
				await client.root(
					async (ctx) =>
						withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 20, order: "descending" }, ctx),
					context,
				)
			).items;
		const items = await entries();
		assert.equal(
			items.filter(
				(e) => e.model?.[0]?.role === "user" && e.model[0].content.at(-1)?.text === "Monthly report\nQ1: Yes",
			).length,
			1,
		);
		assert.equal(
			items.filter(
				(e) =>
					e.model?.[0]?.role === "user" &&
					e.model[0].content.at(-1)?.text === `Revision 1 · Monthly report\n${revised}`,
			).length,
			1,
		);
		await connectedReply({ b, wait, scoped, typeNote, entries });
		await (await import("./delivery-integrity.mjs")).deliveryIntegrity({ b, wait, scoped, typeNote, entries, t, addr });
		await compactRound({ b, wait, scoped, typeNote, entries });
		await (await import("./bounded-repair.mjs")).boundedRepair({ t, pi, client, wait, fence, scoped });
		await (await import("./legacy-handoff.mjs")).legacyHandoff({ t, pi, client, context });
		await (await import("./partial-failure.mjs")).partialFailure({ t, pi, client, context, wait, fence, typeNote });
		await (await import("./changing-advice.mjs")).changingAdvice({ t, pi, context, wait, fence });
		await (await isolated.get("long-answers")())({ t, pi, client, wait, scoped });
		await (await import("./quick-choice.mjs")).quickChoice({ t, pi, client, wait, fence, typeNote, scoped });
		await (await import("./review-contributions.mjs")).reviewContributions({ t, pi, client, wait, scoped, typeNote });
		await (await import("./responsive-evidence.mjs")).responsiveEvidence({ t, pi, client, wait, typeNote, scoped });
		await (await isolated.get("device-workflow")())({ t, pi, client, wait });
		await (await isolated.get("inspection")())({ t, pi, client, wait, scoped });
		await (await isolated.get("quiet-typing")())({ t, pi, client, wait, scoped });
		await (await isolated.get("monitoring")())({ t, pi, client, wait, scoped });
		await (await isolated.get("monitoring-conflict")())({ t, pi, client, wait, scoped });
		await (await isolated.get("failed-reservation")())({ t, pi, client, wait, scoped });
		await (await isolated.get("analysis-state")())({ t, pi, client, wait, scoped });
		await (await isolated.get("sensitive-conflicts")())({ t, pi, client, wait, scoped });
		await (await isolated.get("decision-parity")())({ t, pi, client, wait, scoped });
	}
	try {
		console.log("browser ready");
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const client = await server.client(t.as, context);
		if (focus === undefined) await runFull(pi, client);
		else await (await isolated.get(focus)())({ t, pi, client, wait, scoped });
		assert.deepEqual(b.errors, []);
		assert.deepEqual(server.errors, []);
		if (focus === undefined) console.log("Verified single delivery and revision.");
	} catch (error) {
		console.error(
			"Page:",
			await b.evaluate("document.body.innerText.slice(0,850)").catch(() => ""),
			b.errors.slice(0, 2),
			server.errors.map((e) => e.kind),
		);
		throw error;
	} finally {
		await t.close(context);
	}
} finally {
	await rm(root, { recursive: true, force: true });
}
