import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import { lessons } from "./connected-reply.mjs";
import { rule } from "./changing-advice.mjs";

export const rates = {
	kind: "analysis",
	id: "rates",
	title: "Rates",
	sourceKind: "illustration",
	itemColumn: "School",
	valueColumn: "Rate",
	columns: ["School", "Rate", "Unrelated"],
	rows: [
		["Cedar", "$25", "ignored detail"],
		["Bay", "$32", "not included"],
	],
};
export const plan = {
	kind: "plan",
	id: "proposal",
	title: "Lesson changes",
	steps: [
		{ id: "S2", title: "Change rate", dependsOn: ["S1"] },
		{ id: "S1", title: "Check costs" },
	],
};
export const study = {
	kind: "research",
	id: "study",
	title: "Study",
	findings: [{ id: "F1", claim: "Demand will rise", basis: "inference", explanation: "Limited sample", sources: [] }],
};
export const answer = {
	...lessons,
	rules: [rule],
	title: "Pricing review",
	sections: [...lessons.sections, rates, plan, study],
};

export async function reviewContributions({ t, pi, client, wait, scoped, typeNote }) {
	const { server, browser: b } = t;
	const provider = await testModelProvider(
		server,
		{
			workspace: pi,
			by: t.as,
			name: "Review",
			script: ["Review these options.\n\n```genui\n" + JSON.stringify(answer) + "\n```", "Review received."],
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
					name: "Review test",
					by: { kind: "person", person: t.as.person },
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				},
				ctx,
			),
		context,
	);
	const addr = { session, conversation: "1" };
	await client.root(
		async (ctx) =>
			withTicks(await ctx.get(AgentConversation, addr), "send").submit(
				{ parts: ["Compare costs."], requestId: uuidv7(), whenBusy: "followUp" },
				ctx,
			),
		context,
	);
	await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
	const scope = 'dialog[aria-label="Pricing review"] ';
	const panel = `document.querySelector('${scope}')`;
	const hasButton = (label) =>
		`[...${panel}.querySelectorAll('button')].some(e=>e.innerText.trim()===${JSON.stringify(label)} && !e.disabled)`;
	const click = (label) => scoped(answer.title, label);
	await wait(panel);
	await click("Pass");
	await click("Include estimate");
	await b.evaluate(`(() => {
		const input=${panel}.querySelector('[aria-label="Quantity (lessons)"]');
		input.focus(); input.select(); document.execCommand('insertText',false,'60');
	})()`);
	await wait(hasButton("Include estimate"));
	await wait(`${panel}.innerText.includes("Advice changed: Pass costs less")`);
	await click("Include estimate");
	await click("Cancel");
	await wait(`${panel}.innerText.includes('Included: Estimate · Pay per lesson: 40 lessons')`);
	await click("Include estimate");
	await click("Replace");
	await wait(`${panel}.innerText.includes('Included: Estimate · Pay per lesson: 60 lessons')`);
	await b.evaluate(`(() => {
		const input=${panel}.querySelector('[aria-label="Quantity (lessons)"]');
		input.focus(); input.select(); document.execCommand('insertText',false,'40');
	})()`);
	await click("Include estimate");
	await click("Keep both");
	// A read-only capability returning synthetic data, never a real file handle.
	await b.evaluate(`(() => {
		window.fixtureRows='Cedar,$28,credential-sentinel\\nBay,$31,ignored';
		window.showOpenFilePicker=async()=>[{
			queryPermission: async ({mode}) => mode==='read' ? 'granted' : 'denied',
			getFile: async () => new File(['School,Rate,Unrelated\\n'+window.fixtureRows], 'rates.csv', {type:'text/csv'})
		}];
	})()`);
	await click("Include Bay");
	await click("Add note on Bay");
	await typeNote("Note on Bay", "Unrelated note", scope);
	await click("Remove context");
	await click("Include Cedar");
	await click("Add note on Cedar");
	await typeNote("Note on Cedar", "Check this rate", scope);
	await click("Sort by School");
	const rows = `${panel}.querySelector('[aria-label="Rates records"]')`;
	await wait(`${rows}.innerText.startsWith('Bay')`);
	await b.evaluate(`(() => {
		const input=${panel}.querySelector('[aria-label="Filter Rates"]');
		input.focus(); document.execCommand('insertText',false,'Bay');
	})()`);
	await wait(`!${rows}.innerText.includes('Cedar')`);
	await b.evaluate(`${panel}.querySelector('[aria-label="Rates"] summary').click()`);
	await click("Monitor file · read only");
	await wait(`${rows}.innerText.includes('$31')`);
	await b.evaluate(`(() => {
		const input=${panel}.querySelector('[aria-label="Filter Rates"]');
		input.focus(); input.select(); document.execCommand('delete');
	})()`);
	await wait(`${rows}.innerText.includes('Cedar · Rate: $28')`);
	await click("Include Cedar");
	await click("Cancel");
	await b.evaluate(`window.fixtureRows='Bay,$29,private-marker'`);
	await click("Check now");
	await wait(
		`${rows}.innerText.includes('$29') && !${rows}.innerText.includes('Cedar') && ${panel}.innerText.includes('Cedar · Rate: $25')`,
	);
	assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Note on Cedar"]').value`), "Check this rate");
	await click("Comment on S2");
	await typeNote("Note on S2", "Delay one month", scope);
	await click("Sort steps by ID");
	await wait(`${panel}.querySelector('[aria-label="Lesson changes steps"]').innerText.startsWith('S1')`);
	await click("Challenge F1");
	await wait(`${panel}.innerText.includes('Finding challenge') && !${panel}.innerText.includes('Saving…')`);
	await b.reload();
	await wait(`${panel}?.innerText.includes('Finding challenge')`);
	const expected = [
		"Pricing review",
		"Q1: Pass",
		"Alternative 1 · Estimate · Pay per lesson: 60 lessons × $25 = $1,500",
		"Alternative 2 · Estimate · Pay per lesson: 40 lessons × $25 = $1,000",
		"Illustration · Rates · Cedar · Rate: $25",
		"  Note: Check this rate",
		"Plan review (proposal only) · Lesson changes · S2: Change rate",
		"  Note: Delay one month",
		"Finding challenge · Study · F1: Demand will rise",
	].join("\n");
	await click((await b.evaluate(hasButton("Review reply"))) ? "Review reply" : "Edit reply");
	const editor = `${panel}.querySelector('textarea[aria-label="Reply to Pi"]')`;
	await wait(`${editor}?.value === ${JSON.stringify(expected)} && ${hasButton("Send reply")}`);
	await click("Send reply");
	await wait(`document.body.innerText.includes('Review received.')`);
	const { items } = await client.root(
		async (ctx) =>
			withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 20, order: "descending" }, ctx),
		context,
	);
	assert.deepEqual(
		items.filter((e) => e.model?.[0]?.role === "user").map((e) => e.model[0].content.at(-1)?.text),
		["Compare costs.", expected],
	);
	console.log("Verified reviewed contributions and exact delivery.");
}
