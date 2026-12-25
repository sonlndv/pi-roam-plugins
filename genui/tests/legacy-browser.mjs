import { checkAppearance } from "./appearance-browser.mjs";
import { examples } from "../dist/examples.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN ?? "/usr/bin/chromium" });
try {
	await checkAppearance(browser);
	const page = await browser.newPage();
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto(pathToFileURL("dist/preview.html").href);
	const source = `$p = "Yes"
Card("Offline",[Button("Add note",Queue("Keep this comment")), Form([Choice($p,["Yes","No"],label:"Q1")],submit:"Review choice")])`;
	await page.locator("textarea").fill(source);
	await page.getByText("Run", { exact: true }).click();
	const frame = page.frameLocator("iframe");
	await frame.getByText("Add note", { exact: true }).click();
	await frame.getByText("Review reply", { exact: true }).click();
	await page.getByText("Keep this comment", { exact: true }).waitFor();
	assert.equal(await page.getByRole("button", { name: "Add to reply" }).count(), 0, "Gallery offers stay preview-only");
	assert.equal(
		await frame.getByText("Review reply", { exact: true }).count(),
		1,
		"Reviewing a queue does not remove its items",
	);
	await frame.getByText("Review choice", { exact: true }).click();
	await page.getByText(/Q1: Yes/).waitFor();
	assert.equal(await frame.getByText("Submitted", { exact: true }).count(), 0);
	assert.match(await page.locator("pre").innerText(), /Keep this comment/);
	async function runLegacy(spec) {
		await page.getByLabel("Playground", { exact: true }).fill(spec + "\n");
		const old = await page.locator("iframe").elementHandle();
		// Restart changes layout when an iframe resizes; activate by keyboard.
		await page.getByText("Run", { exact: true }).press("Enter");
		await page.waitForFunction((x) => !x.isConnected, old);
		await old.dispose();
		await page.waitForFunction(() => document.querySelector("iframe")?.getBoundingClientRect().height > 0);
	}
	for (const [spec, diagnostic] of [
		['Card("Photo", [Image("sample.webp", alt: "Sample")])', /Paseo service/],
		['Text(Load("summary.json"))', /Paseo service/],
		['Card("Broken", [', /expected/i],
	]) {
		await runLegacy(spec);
		const fallback = frame.getByRole("alert");
		assert.match(await fallback.locator("pre").first().innerText(), diagnostic);
		assert.equal(await fallback.locator("pre").last().innerText(), spec + "\n");
	}
	assert.equal(Object.keys(examples).length, 103);
	for (const [name, spec] of Object.entries(examples)) {
		await runLegacy(spec);
		const root = frame.locator("#root");
		assert.equal(await root.locator("[role=alert] pre").count(), 0, name);
		assert.ok((await root.innerText()).trim().length, name);
	}
	console.log("Rendered 103/103 offline examples; verified service and invalid-source fallbacks separately.");
	async function choose(name) {
		await page.getByLabel("Example", { exact: true }).click();
		await page.getByText(name, { exact: true }).click();
	}
	await choose("Quick choice");
	const quick = page.getByRole("group", { name: "Use the monthly report?" });
	for (const name of ["Send Yes", "Send No"]) assert.ok(await quick.getByRole("button", { name }).isDisabled());
	for (const [name, title, content] of [
		["Connected answer", "Lesson plans", "$1,000"],
		["v2 · Decisions", "Monthly report", "Keep a snapshot of the reviewed data?"],
		["v2 · Plan review", "Reporting changes", "Define the schema"],
		["v2 · Research", "What changed?", "The number of lessons is disputed."],
		["v2 · Analysis", "Teaching costs", "Illustrative data"],
	]) {
		await choose(name);
		const sample = page.getByRole("dialog", { name: title });
		assert.ok((await sample.innerText()).includes(content), name);
		assert.ok(await sample.getByRole("button", { name: "Submit", exact: true }).isDisabled(), name);
	}
	console.log("Rendered 6/6 native samples with delivery disabled.");
	const panel = page.getByRole("dialog", { name: "Teaching costs" });
	await panel.getByText("Pivot, filter & calculate").click();
	await panel.getByLabel("Pivot columns").selectOption("Role");
	const table = panel.getByRole("region", { name: "Pivot table" });
	await table.getByText("Assistant").waitFor();
	await panel.getByText("Expand", { exact: true }).click();
	await panel.getByLabel("Formula", { exact: true }).fill("[Lessons] * [Rate]");
	await panel.getByText("Calculate", { exact: true }).click();
	await table.getByText("288", { exact: true }).waitFor();
	await panel.getByText("Back to chat").click();
	await panel.getByText("Undo", { exact: true }).click();
	await table.getByText("16", { exact: true }).waitFor();
	assert.equal(await panel.getByText("Submit", { exact: true }).isDisabled(), true);
	console.log("Verified native pivot, expanded formula, inline Undo.");
	await page.getByText("Restart", { exact: true }).click();
	// Exercise the browser host adapter with a read-only capability, not a real personal file.
	await page.evaluate(() => {
		window.fixture = { allowed: true, count: 120 };
		window.showOpenFilePicker = async () => [
			{
				queryPermission: async () => (window.fixture.allowed ? "granted" : "denied"),
				getFile: async () =>
					new File(["Cost\n" + "1\n".repeat(window.fixture.count)], "approved.csv", { type: "text/csv" }),
			},
		];
	});
	await page.getByText("Restart", { exact: true }).click();
	await panel.getByText(/Snapshot · date unknown/).click();
	await panel.getByText("Monitor file · read only").click();
	await panel.getByText("120 of 120 records").waitFor();
	await panel.getByLabel("Ask Pi", { exact: true }).fill("Kiểm tra tổng số");
	await page.evaluate(() => (window.fixture.count = 137));
	await panel.getByText("Check now").click();
	await panel.getByText(/reviewing 120 records, latest 137/).click();
	assert.ok(await panel.getByText("Use newer values").isDisabled());
	await panel.getByText("120 of 120 records").waitFor();
	await panel.getByLabel("Ask Pi", { exact: true }).fill("");
	await panel.getByText("Use newer values").click();
	await panel.getByText("137 of 137 records").waitFor();
	await panel.getByLabel("Ask Pi", { exact: true }).fill("Keep the reviewed count");
	await page.evaluate(() => (window.fixture.allowed = false));
	await panel.getByText("Check now").click();
	await panel.getByText(/Read permission lost/).waitFor();
	await panel.getByText("137 of 137 records").waitFor();
	assert.equal(await panel.getByLabel("Ask Pi", { exact: true }).inputValue(), "Keep the reviewed count");
	assert.equal(await panel.getByText("Check now").count(), 0);
	assert.doesNotMatch(await panel.innerText(), /Live view/);
	console.log("Verified review snapshot, comparison, explicit switch and revoked file access.");
	assert.deepEqual(errors, []);
	console.log("Legacy queue, preview and draft-only status verified.");
} finally {
	await browser.close();
}
