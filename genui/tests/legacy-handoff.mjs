import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { SIGN_IN_STORAGE, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

const calculator = (title) =>
	"```ui\n" +
	`Card("${title}", [Button("Offer total", Send("Estimate $25")), Button("Queue rate", Queue("Rate $5")), List([{title:"Lessons"}], comments: true), Button("Copy rate", Copy("Rate $5")), Button("Rate info", OpenUrl("https://example.org/lessons"))])` +
	"\n```";

const decision = {
	kind: "decision",
	title: "Lessons",
	questions: [{ id: "Q1", prompt: "Use the rate?", options: [{ label: "Yes" }, { label: "No" }] }],
};
const mixed = ["Received total.", calculator("New calculator"), "```genui\n" + JSON.stringify(decision) + "\n```"].join(
	"\n\n",
);

const idleReviews = [
	"Received price.",
	calculator("Review calculator"),
	...[
		{ kind: "research", title: "Evidence", findings: [{ id: "F", claim: "Costs vary", basis: "unknown", explanation: "No data.", sources: [] }] },
		{ kind: "analysis", title: "Invoices", columns: ["Cost"], rows: [[25]] },
	].map(card => "```genui\n" + JSON.stringify(card) + "\n```"),
].join("\n\n");

// Sanitized late action: ordinary text mentioning a service is not a service call.
const late = [
	"Received choice.",
	...Array(6).fill('```ui\nText("Details")\n```'),
	'```ui\n$units = 4\nCard("Image() pricing", [Stepper($units, label: "Copies"), Metric("Cost", "$" + fmt($units * 5)), Button("Offer price", Send("Cost $" + fmt($units * 5)))])\n```',
	"```genui\n" + JSON.stringify({ ...decision, title: "Printing" }) + "\n```",
].join("\n\n");

async function checkBridge(page, frame) {
	const iframe = frame.owner();
	await frame.getByText("Offer total", { exact: true }).waitFor();
	assert.equal(await iframe.getAttribute("sandbox"), "allow-scripts");
	assert.equal(await iframe.getAttribute("referrerpolicy"), "no-referrer");
	const policy = await frame.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute("content");
	assert.match(policy, /default-src 'none'; script-src 'sha256-[^']+';/);
	assert.doesNotMatch(policy, /unsafe-/);
	const message = { kind: "draft", text: "Ignored" };
	for (const fault of [
		{ wrongWindow: true, data: message },
		{ origin: "https://example.org", data: message },
		{ data: { ...message, kind: "unknown" } },
		{ data: { ...message, kind: "submit" } },
		{ data: { ...message, text: "x".repeat(32001) } },
		{ data: { kind: "link", text: "javascript:alert(1)" } },
		{ data: { ...message, submit: true } },
	]) {
		await iframe.evaluate((el, { wrongWindow, origin = "null", data }) => {
			window.dispatchEvent(
				new MessageEvent("message", { source: wrongWindow ? window : el.contentWindow, origin, data }),
			);
			return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
		}, fault);
		assert.equal(
			await page.getByRole("region", { name: "Card offer" }).count(),
			0,
			"Unexpected offer for invalid frame message",
		);
	}
	await frame.getByText("Copy rate", { exact: true }).click();
	const preview = page.getByRole("region", { name: "Card offer" });
	assert.equal(await preview.locator("pre").innerText(), "Rate $5");
	await preview.getByRole("button", { name: "Copy", exact: true }).click();
	await preview.getByText("Copied", { exact: true }).waitFor();
	await frame.getByText("Rate info", { exact: true }).click();
	const link = preview.getByRole("link", { name: "Open link" });
	assert.equal(await link.getAttribute("href"), "https://example.org/lessons");
	assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
	await preview.getByRole("button", { name: "Dismiss" }).click();
}

export async function legacyHandoff({ t, pi, client, context }) {
	const { server, as, origin } = t;
	const provider = await testModelProvider(
		server,
		{ workspace: pi, by: as, script: [calculator("Old calculator"), mixed, late, idleReviews, "Received estimate only."] },
		context,
	);
	const { workspace: session } = await server.host.root(
		async (ctx) =>
			makeWorkspace(
				await ctx.get(Things, {}),
				SessionWorkspace,
				{
					workspace: pi,
					name: "Legacy handoff",
					by: { kind: "person", person: as.person },
					input: { model: { provider, model: ids.model("faux-1"), thinking: "off" } },
				},
				ctx,
			),
		context,
	);
	const conversation = async (action) =>
		client.root(async (ctx) => action(await ctx.get(AgentConversation, { session, conversation: "1" }), ctx), context);
	await conversation((agent, ctx) =>
		withTicks(agent, "send").submit({ parts: ["Show an example."], requestId: uuidv7(), whenBusy: "followUp" }, ctx),
	);
	const replies = async () =>
		(await conversation((agent, ctx) => withTicks(agent, "read").entries({ limit: 20, order: "ascending" }, ctx))).items
			.filter((e) => e.model?.[0]?.role === "user")
			.map((e) => e.model[0].content.at(-1)?.text);
	// FrameLocator can exercise the opaque iframe without giving Pi DOM access.
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN });
	try {
		const issued = await server.host.root(
			async (ctx) =>
				(await ctx.get(SignIns, {})).issue(
					{
						person: as.person,
						name: as.name,
						provider: "test",
						subject: as.person,
						label: "frame test",
						kind: "browser",
					},
					ctx,
				),
			context,
		);
		const page = await browser.newPage({
			storageState: {
				cookies: [],
				origins: [{ origin, localStorage: [{ name: SIGN_IN_STORAGE, value: issued.token }] }],
			},
		});
		page.setDefaultTimeout(8000);
		const errors = [];
		page.on("pageerror", (e) => errors.push(e.message));
		await page.addInitScript(() => {
			if (window === parent) return;
			window.envelopes = [];
			addEventListener("message", ({ data, source }) => {
				if (source !== parent) return;
				const shape = Object.keys(data).sort().join(",");
				const privateText = /Unrelated draft|Kiểm tra giá/.test(JSON.stringify(data));
				window.envelopes.push(privateText ? "private" : `${data.kind}:${shape}`);
			});
		});
		await page.goto(origin + targetPath([pi, session], { kind: "workspace", workspace: session }));
		const composer = page.locator("[data-composer] [contenteditable=true]");
		await composer.fill("Unrelated draft");
		const before = await composer.innerText();
		const sent = ["Show an example."];
		const button = (scope, name) => scope.getByRole("button", { name, exact: true });
		for (const standalone of [true, false]) {
			const frame = page.frameLocator('iframe[title="Interactive GenUI card"]').last();
			const press = (label) => frame.getByText(label, { exact: true }).click();
			const panel = page.getByRole("dialog", { name: standalone ? "Card reply" : "Lessons", exact: true });
			if (standalone) await checkBridge(page, frame);
			else await panel.getByText("Yes", { exact: true }).click();
			await press("Queue rate");
			await press("Comment");
			await frame.getByPlaceholder("Comment").fill("Kiểm tra giá");
			await press("Save");
			await press("Review reply");
			const queued = 'Rate $5\n\nOn "Lessons": Kiểm tra giá';
			const offer = page.getByRole("region", { name: "Card offer" }).locator("pre");
			assert.equal(await offer.innerText(), queued);
			await button(page, "Dismiss").click();
			if (standalone) assert.equal(await panel.count(), 0);
			else assert.doesNotMatch(await panel.innerText(), /Kiểm tra giá/);
			await press("Offer total");
			const text = queued + "\n\nEstimate $25";
			assert.equal(await offer.innerText(), text);
			await button(page, "Add to reply").click();
			assert.equal(await composer.innerText(), before, "Only the native draft may change");
			await frame.getByText("Review reply", { exact: true }).waitFor();
			assert.equal(await frame.getByText("Submitted", { exact: true }).count(), 0);
			const expected = standalone ? text : "Lessons\nQ1: Yes\n" + text;
			async function checkReview() {
				await button(panel, standalone ? "Edit reply" : "Review reply").click();
				assert.equal(await panel.getByLabel("Reply to Pi", { exact: true }).inputValue(), expected);
				await panel.getByText("Saving…").waitFor({ state: "hidden" });
			}
			await checkReview();
			await page.reload();
			await checkReview();
			await frame.getByText("Offer total", { exact: true }).waitFor();
			assert.equal(await frame.getByText("Review reply", { exact: true }).count(), 0);
			const messages = await frame.locator("body").evaluate(() => window.envelopes);
			assert.ok(messages.includes("show:kind,source,theme"));
			assert.ok(messages.every((message) => message === "show:kind,source,theme" || message === "theme:kind,theme"));
			assert.deepEqual(await replies(), sent);
			await button(panel, "Send reply").click();
			await page.getByText(standalone ? "Received total." : "Received choice.", { exact: true }).waitFor();
			sent.push(expected);
			assert.deepEqual(await replies(), sent);
			assert.equal(await composer.innerText(), before);
		}
		console.log("Verified old Send, Queue and comment handoff in standalone and mixed replies.");
		const panel = page.getByRole("dialog", { name: "Printing" });
		const summary = page.getByText("Interactive view 7", { exact: true });
		await summary.click();
		const frame = page.frameLocator("details[open] iframe[title='Interactive GenUI card']");
		await frame.getByText("$20", { exact: true }).waitFor();
		await frame.getByText("+", { exact: true }).click();
		await frame.getByText("$25", { exact: true }).waitFor();
		await summary.click();
		await summary.click();
		await frame.getByText("$25", { exact: true }).waitFor();
		await frame.getByText("Offer price", { exact: true }).click();
		assert.equal(await page.getByRole("region", { name: "Card offer" }).locator("pre").innerText(), "Cost $25");
		await button(page, "Add to reply").click();
		await page.getByRole("region", { name: "Card offer" }).waitFor({ state: "hidden" });
		await panel.getByText("Saving…").waitFor({ state: "hidden" });
		await panel.getByRole("radio", { name: "No", exact: true }).click();
		await panel.getByText("1 selected", { exact: true }).waitFor();
		await button(panel, "Review reply").click();
		const expected = "Printing\nQ1: No\nCost $25";
		assert.equal(await panel.getByLabel("Reply to Pi", { exact: true }).inputValue(), expected);
		assert.deepEqual(await replies(), sent);
		await button(panel, "Send reply").click();
		await page.getByText("Received price.", { exact: true }).waitFor();
		assert.deepEqual(await replies(), [...sent, expected]);
		assert.equal(await composer.innerText(), before);
		console.log("Verified the seventh view recalculates, survives collapse and contributes once after review.");
		const idle = page.getByRole("dialog", { name: "Combined reply" });
		await idle.getByText("Evidence", { exact: true }).waitFor();
		await idle.getByText("Invoices", { exact: true }).waitFor();
		await page.frameLocator('iframe[title="Interactive GenUI card"]').last().getByText("Offer total", { exact: true }).click();
		await button(page, "Add to reply").click();
		await idle.getByText("Estimate $25", { exact: true }).waitFor();
		assert.equal(await idle.getByLabel("Reply preview").innerText(), "Estimate $25");
		await button(idle, "Send reply").click();
		await page.getByText("Received estimate only.", { exact: true }).waitFor();
		assert.deepEqual(await replies(), [...sent, expected, "Estimate $25"]);
		assert.equal(await composer.innerText(), before);
		console.log("Verified a reviewed offer alone beside idle analysis and research sections.");
		assert.deepEqual(errors, []);
	} finally {
		await browser.close();
	}
}
