import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN ?? "/usr/bin/chromium" });
try {
	const page = await browser.newPage({ viewport: { width: 360, height: 640 }, colorScheme: "dark" });
	await page.goto(pathToFileURL("dist/preview.html").href);
	const source = 'Card("Summary", [Markdown("**Renders inline**"), Progress(0.5, max:1), Text("Example: Markdown(123)")])\n';
	await page.getByText("Edit source (ui)", { exact: true }).click();
	await page.getByLabel("Playground", { exact: true }).fill(source);
	const old = await page.locator("iframe").elementHandle();
	await page.getByRole("button", { name: "Run", exact: true }).press("Enter");
	await page.waitForFunction(node => !node.isConnected, old);
	const frame = page.frameLocator("iframe");
	await frame.getByText("Summary", { exact: true }).waitFor();
	const content = await frame.locator("#root").innerText();
	assert.doesNotMatch(content, /`Markdown` is not a component/);
	const prose = frame.getByText("Renders inline", { exact: true });
	await prose.waitFor();
	assert.ok(Number(await prose.evaluate(node => getComputedStyle(node).fontWeight)) >= 600);
	assert.match(content, /50%/);
	assert.match(content, /Example: Markdown\(123\)/);
	assert.equal(await frame.getByRole("alert").count(), 0);
	await frame.getByText("Source", { exact: true }).click();
	assert.ok((await frame.locator("#root").innerText()).includes(source.trim()));
	console.log("Legacy Markdown renders inline without altering literal text or sibling components.");
} finally {
	await browser.close();
}
