import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { DESKTOP, ids, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

export const evidence = [
	"Annual billing saves $20.",
	"```mermaid\nflowchart LR\nInvoice --> Payment\n```",
	"|Schedule|Yearly total|\n|---|---|\n|Monthly|$120|\n|Annual|$100|",
].join("\n\n");
export const missed = `${evidence}\n\nMonthly or annual?`;

export async function boundedRepair({ t, pi, client, wait, fence, scoped }) {
	const { server, browser: b, as: by } = t;
	const controls = fence({
		kind: "decision",
		title: "Billing schedule",
		questions: [{ id: "Q1", prompt: "Monthly or annual?", options: [{ label: "Monthly" }, { label: "Annual" }] }],
	});
	const provider = await testModelProvider(
		server,
		{ workspace: pi, by, name: "Bounded repair", script: [missed, controls, "Schedule reply received."] },
		context,
	);
	const { workspace: session } = await server.host.root(
		async (ctx) => makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
			workspace: pi,
			name: "Bounded repair",
			by: { kind: "person", person: by.person },
			input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
		}, ctx),
		context,
	);
	const addr = { session, conversation: "1" };
	const transcript = async () => {
		const { items } = await client.root(
			async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 20, order: "ascending" }, ctx),
			context,
		);
		return items.map((entry) => entry.model?.[0]).filter((m) => m?.role === "assistant" || m?.role === "user")
			.map((m) => typeof m.content === "string" ? m.content : m.content.at(-1).text);
	};
	const input = "Compare billing schedules and ask me.";
	await b.size(DESKTOP);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const composer = "[data-composer] [contenteditable=true]";
	await wait(`document.querySelector('${composer}')`);
	await b.type(composer, "Keep this draft");
	await client.root(
		async (ctx) => withTicks(await ctx.get(AgentConversation, addr), "send").submit(
			{ parts: [input], requestId: uuidv7(), whenBusy: "followUp" }, ctx,
		),
		context,
	);
	const panel = `document.querySelector('dialog[aria-label="Billing schedule"]')`;
	await wait(panel);
	const original = await transcript();
	assert.match(original[2], /GenUI.*no tools/);
	assert.deepEqual(original, [input, missed, original[2], controls]);
	assert.equal(await b.evaluate(`${panel}.querySelectorAll('[aria-label="Round summary"]').length`), 0);
	assert.equal(await b.evaluate(`${panel}.querySelectorAll('[aria-checked="true"]').length`), 0);
	assert.match(await b.text("body"), /Annual billing saves \$20\..*Yearly total.*\$100/s);
	await scoped("Billing schedule", "Annual");
	await wait(`[...${panel}.querySelectorAll('button')].some(el=>el.innerText.trim()==='Send reply' && !el.disabled)`);
	assert.deepEqual(await transcript(), original);
	await scoped("Billing schedule", "Send reply");
	await wait(`document.body.innerText.includes('Schedule reply received.')`);
	assert.deepEqual(await transcript(), [...original, "Billing schedule\nQ1: Annual", "Schedule reply received."]);
	assert.match(await b.text(composer), /Keep this draft/);
	console.log("Verified one mixed-answer formatting turn, preserved evidence, deliberate reply and untouched composer.");
}
