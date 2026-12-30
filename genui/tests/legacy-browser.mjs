import { checkAppearance } from "./appearance-browser.mjs";
import { checkSlider } from "./slider-browser.mjs";
import { examples } from "../dist/examples.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { pathToFileURL } from "node:url";

async function checkPicker(browser) {
	const page = await browser.newPage();
	page.setDefaultTimeout(4000);
	const errors = [];
	page.on("pageerror", e => errors.push(e.message));
	await page.goto(pathToFileURL("dist/preview.html").href);
	const trigger = page.getByLabel("Example", { exact: true });
	const search = page.getByLabel("Search examples");
	const editor = page.getByLabel("Playground", { exact: true });
	const compatibility = page.getByText("Compatibility. Replies stay here. Copy and Open link work only when you choose them.");
	const run = page.getByRole("button", { name: "Run", exact: true });
	const frame = page.frameLocator("iframe");
	await frame.getByText("Estimate", { exact: true }).waitFor();
	assert.equal(await editor.isVisible(), false, "leave source closed until requested");
	await compatibility.waitFor();
	await page.keyboard.press("Tab");
	assert.ok(await trigger.evaluate(el => el === document.activeElement), "Tab reaches the picker");
	await page.keyboard.press("Enter");
	await search.waitFor();
	assert.equal(await page.getByRole("option").count(), 109);
	assert.ok(await page.getByRole("group", { name: /Show trends/ }).isVisible());
	await page.keyboard.type("not a match");
	await page.getByText("No matching examples").waitFor();
	await page.keyboard.press("Escape");
	await search.waitFor({ state: "hidden" });
	assert.ok(await trigger.evaluate(el => el === document.activeElement), "Escape returns focus");
	await frame.getByText("Estimate", { exact: true }).waitFor();
	await page.getByText("Edit source (ui)", { exact: true }).click();
	const original = await editor.inputValue();
	const applied = `Text("Đã chạy")`;
	const draft = `Text("Bản nháp chưa chạy")`;
	await editor.fill(applied);
	await run.click();
	await frame.getByText("Đã chạy", { exact: true }).waitFor();
	await editor.fill(draft);
	const select = async name => {
		await trigger.press("Enter");
		await search.fill(name);
		await search.press("Enter");
		await search.waitFor({ state: "hidden" });
	};
	await select("Connected answer");
	await page.getByText("Edit source (JSON)", { exact: true }).waitFor();
	await page.getByText("Native reply", { exact: true }).waitFor();
	assert.equal(JSON.parse(await editor.inputValue()).title, "Lesson plans");
	await select("Choice");
	await frame.getByText("Đã chạy", { exact: true }).waitFor();
	assert.equal(await editor.inputValue(), draft);
	const old = await page.locator("iframe").elementHandle();
	await page.getByRole("button", { name: "Restart", exact: true }).click();
	await page.waitForFunction(el => !el.isConnected, old);
	await frame.getByText("Đã chạy", { exact: true }).waitFor();
	assert.equal(await editor.inputValue(), draft);
	const restore = page.getByRole("button", { name: "Restore original" });
	await restore.press("Enter");
	const cancel = page.getByRole("button", { name: "Cancel", exact: true });
	assert.ok(await cancel.evaluate(el => el === document.activeElement), "prefer the safe option when confirming");
	await page.keyboard.press("Enter");
	assert.equal(await editor.inputValue(), draft);
	await restore.click();
	await page.getByRole("button", { name: "Discard edits" }).press("Enter");
	await frame.getByText("Estimate", { exact: true }).waitFor();
	assert.equal(await editor.inputValue(), original);
	assert.ok(await page.locator("summary").evaluate(el => el === document.activeElement));
	for (const key of ["Findings", "Findings-ship"]) {
		await select(key);
		await frame.getByText("Fix all", { exact: true }).waitFor();
		await compatibility.waitFor();
		for (const [action, start] of [["Fix all", /^Fix all 5 findings/], ["Fix this", /^Fix (?!all)/]]) {
			await frame.getByText(action, { exact: true }).first().click();
			const offer = page.getByRole("region", { name: "Card offer" });
			await offer.getByText("Proposed reply").waitFor();
			assert.match(await offer.locator("pre").innerText(), start);
			assert.deepEqual(await offer.getByRole("button").allTextContents(), ["Copy", "Dismiss"]);
			await offer.getByText("Dismiss").click();
		}
	}
	await select("List");
	const url = page.url();
	await frame.getByText("Bump vitest to 4.1", { exact: true }).click();
	const offer = page.getByRole("region", { name: "Card offer" });
	const link = offer.getByRole("link", { name: "Open link" });
	assert.equal(await link.getAttribute("href"), "https://github.com/vitest-dev/vitest/releases");
	assert.equal(page.url(), url);
	assert.equal(page.context().pages().length, 1);
	assert.equal(await offer.getByRole("button", { name: "Copy" }).count(), 1);
	await compatibility.waitFor();
	await select("Chart");
	await editor.fill(examples.Button);
	await run.press("Enter");
	await frame.getByText("Open the PR", { exact: true }).click();
	await offer.getByText("Open a PR for this branch").waitFor();
	assert.equal(await page.getByText("Local visual", { exact: true }).count(), 0);
	await page.getByText("Edited preview. Replies stay here. Copy and Open link work only when you choose them.").waitFor();
	await restore.press("Enter");
	await page.getByRole("button", { name: "Discard edits" }).press("Enter");
	await page.getByText("Local visual", { exact: true }).waitFor();
	assert.equal(await editor.inputValue(), examples.Chart);
	assert.deepEqual(errors, []);
	await page.close();

	const phone = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
	phone.setDefaultTimeout(4000);
	await phone.goto(pathToFileURL("dist/preview.html").href);
	await phone.frameLocator("iframe").getByText("Estimate", { exact: true }).waitFor();
	await phone.emulateMedia({ forcedColors: "active" });
	await phone.evaluate(() => document.documentElement.style.fontSize = "24px");
	await phone.getByLabel("Example", { exact: true }).tap();
	await phone.getByLabel("Search examples").fill("CalendarHeatmap");
	const match = phone.getByRole("option", { name: /CalendarHeatmap/ });
	const box = await match.boundingBox();
	assert.ok(box.height >= 44 && box.x >= 0 && box.x + box.width <= 321, JSON.stringify(box));
	await match.tap();
	await phone.frameLocator("iframe").getByText("Workouts", { exact: true }).waitFor();
	await phone.getByText("Local visual", { exact: true }).waitFor();
	await phone.getByText("Edit source (ui)", { exact: true }).tap();
	assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
	await phone.close();
	console.log("Verified keyboard and touch search, misses, Escape, per-example edits, Restart and confirmed restore.");
}

async function checkIllustrations(browser, widget) {
	const page = await browser.newPage();
	page.setDefaultTimeout(4500);
	const errors = [];
	page.on("pageerror", e => errors.push(e.message));
	await page.route(/^https?:/, route => {
		errors.push(route.request().url());
		return route.abort();
	});
	await page.goto(pathToFileURL(widget ? "dist/widget.html" : "dist/preview.html").href);
	const card = widget ? page : page.frameLocator("iframe");
	const images = card.locator("img");
	const select = async key => {
		if (widget) return page.locator("select").selectOption(key);
		await page.getByLabel("Example", { exact: true }).click();
		const query = page.getByLabel("Search examples");
		await query.fill(key);
		await query.press("Enter");
		await query.waitFor({ state: "hidden" });
	};
	for (const [key, count, content] of [
		["Compare", 2, "Approved render"], ["Compare-conditions", 2, "Dark, 2x"], ["Compare-three", 3, "Regression"],
		["Acceptance-evidence", 2, "4 of 7 criteria proven"], ["Provenance-deploy", 1, "Probe live URL"],
		["Entity", 3, "Ding brass bell"], ["Entity-list", 1, "Meadow Hill campsite"], ["OptionCards", 4, "Wildflowers"],
	]) {
		if (!widget) await page.setViewportSize({ width: key === "Compare-conditions" ? 320 : 960, height: 780 });
		await select(key);
		await card.getByText(content).first().waitFor();
		await images.nth(count - 1).waitFor({ state: "attached" });
		assert.equal(await images.count(), count, key);
		if (!widget && key === "Compare-conditions") {
			const image = await images.first().boundingBox();
			assert.ok(image.width >= 200, `A phone comparison collapsed to ${image.width}px`);
		}
		// React Native Web decodes into an img and paints its URL on the adjacent background.
		for (const image of await images.all()) {
			assert.ok(await image.evaluate(async img => {
				await img.decode();
				const painted = img.previousElementSibling;
				return img.naturalWidth > 0 && img.naturalHeight > 0 && img.src.startsWith("data:image/") &&
					painted.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
					painted.clientWidth > 0 && painted.clientHeight > 0 && getComputedStyle(painted).backgroundImage.includes(img.src);
			}), key);
		}
		assert.doesNotMatch(await card.locator("#root").innerText(), /Loading image…/);
		await card.getByText(/Sample illustrations/).waitFor();
		if (key === "Compare" || key === "Compare-three") {
			const accessible = await card.locator("#root").ariaSnapshot();
			assert.match(accessible, key === "Compare"
				? /Approved render: 12 jobs.*This build: 11 jobs/s
				: /Approved: 12 jobs.*Regression: 11 jobs.*Fixed: 12 jobs/s);
		}
	}
	await page.getByText(widget ? "Edit in playground" : "Edit source (ui)", { exact: true }).click();
	const editor = page.locator("textarea");
	for (const [source, title] of [
		[examples.OptionCards.replace("landing page", "edited page"), "edited page"],
		[examples.OptionCards, "landing page"],
		[examples.Compare, "Approved render"],
		[examples["Acceptance-evidence"].replace("The gate example", "The edited example"), "The edited example"],
	]) {
		await editor.fill(source);
		await page.getByRole("button", { name: widget ? "Run changes" : "Run", exact: true }).press("Enter");
		await card.getByText(title).first().waitFor();
		await card.getByText(/Sample artwork unavailable/).first().waitFor();
		assert.doesNotMatch(await card.locator("#root").innerText(), /Loading image…/);
		assert.equal(await images.count(), 0);
		assert.equal(await card.getByText(/Sample illustrations/).count(), 0);
	}
	assert.deepEqual(errors, []);
	await page.close();
	console.log(`Verified eight illustrated samples in the ${widget ? "widget" : "gallery"}, no external requests or inherited images.`);
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN ?? "/usr/bin/chromium" });
try {
	await checkPicker(browser);
	await checkIllustrations(browser, false);
	await checkIllustrations(browser, true);
	await checkAppearance(browser);
	await checkSlider(browser);
	const page = await browser.newPage();
	page.setDefaultTimeout(5000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto(pathToFileURL("dist/preview.html").href);
	const source = `$p = "Yes"
Card("Offline",[Button("Add note",Queue("Keep this comment")), Form([Choice($p,["Yes","No"],label:"Q1")],submit:"Review choice")])`;
	await page.getByText("Edit source (ui)", { exact: true }).click();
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
	// The normal pointer and keyboard paths were exercised above. For the
	// exhaustive corpus, issue input and activate the control in one browser
	// call, then wait for the new sandbox to report a height.
	async function renderExample(source) {
		await page.getByLabel("Playground", { exact: true }).evaluate((editor, text) => {
			const previous = document.querySelector("iframe");
			const setValue = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
			setValue.call(editor, text);
			editor.dispatchEvent(new Event("input", { bubbles: true }));
			const run = [...document.querySelectorAll("button")].find((button) => button.textContent.trim() === "Run");
			if (!run) throw new Error("Edited corpus source did not reach the Run control");
			return new Promise((resolve, reject) => {
				const observer = new MutationObserver(() => {
					const next = document.querySelector("iframe");
					if (previous?.isConnected || !(parseFloat(next?.style.height) > 0)) return;
					observer.disconnect();
					clearTimeout(timer);
					resolve();
				});
				const timer = setTimeout(() => {
					observer.disconnect();
					reject(new Error("A fresh sandbox did not report a height"));
				}, 5000);
				// The frame reports height asynchronously; Card applies it to this style.
				observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["style"] });
				run.click();
			});
		}, source + "\n");
		return frame.locator("#root").evaluate((root) => ({
			fallback: root.querySelector("[role=alert] pre")?.innerText,
			text: root.innerText.trim(),
		}));
	}
	// Prove the fast path can see a fresh failure as well as a fresh render.
	const broken = await renderExample('Card("Corpus probe"');
	assert.match(broken.fallback ?? "", /expected/i);
	assert.match(broken.text, /Corpus probe/);
	assert.equal(Object.keys(examples).length, 103);
	for (const [name, spec] of Object.entries(examples)) {
		let result;
		try {
			result = await renderExample(spec);
		} catch (cause) {
			throw new Error(`Could not render gallery example: ${name}`, { cause });
		}
		assert.equal(result.fallback, undefined, name);
		assert.ok(result.text.length, name);
	}
	console.log("Rendered 103/103 offline examples; verified service and invalid-source fallbacks separately.");
	// A 320px host at double text size offers the embedded card much less
	// than 320px. Plots may pan locally; the whole frame must not scroll sideways.
	const original = page.viewportSize();
	await page.setViewportSize({ width: 320, height: 720 });
	await page.evaluate(() => document.documentElement.style.fontSize = "32px");
	for (const name of [
		"Button", "Button-destructive", "DateInput", "Decision", "Decision-percent", "Form", "ListEditor",
		"Other", "Pipeline-stages", "Plan", "Radio", "SegmentedBar", "SegmentedBar-status", "Swatches-long-names",
		"Timer", "Tree", "Chart", "Chart-forecast", "Chart-radar", "Draft", "Json", "Waterfall",
	]) {
		const example = await renderExample(examples[name]);
		assert.ok(example.text && !example.fallback, name);
		const overflow = await frame.locator("#root").evaluate(async (root) => {
			await document.fonts.ready;
			await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
			const cut = [...root.querySelectorAll("[dir=auto]")].filter(el =>
				!el.children.length && el.clientWidth && el.scrollWidth > el.clientWidth + 2 &&
				["hidden", "clip"].includes(getComputedStyle(el).overflowX));
			return { spill: document.documentElement.scrollWidth > innerWidth + 1, cut: cut.map(el => el.innerText) };
		});
		assert.deepEqual(overflow, { spill: false, cut: [] }, name);
		if (name.startsWith("Chart")) {
			const plot = frame.getByRole("region", { name: /chart$/ });
			assert.ok(await plot.evaluate(el => {
				el.scrollLeft = el.scrollWidth;
				return el.scrollLeft > 0;
			}), `${name} can pan within the card`);
		}
	}
	await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
	await page.setViewportSize(original);
	async function choose(name) {
		await page.getByLabel("Example", { exact: true }).click();
		await page.getByRole("option", { name: name.replace(/^v2 · /, ""), exact: true }).click();
	}
	await choose("Connected answer");
	const playground = page.getByLabel("Playground", { exact: true });
	const lesson = JSON.parse(await playground.inputValue());
	const paired = async () => {
		const costs = await page.getByRole("region", { name: "Costs" }).boundingBox();
		const choices = await page.getByRole("radiogroup").first().boundingBox();
		return choices.x >= costs.x + costs.width && choices.y < costs.y + costs.height;
	};
	const quantity = page.getByLabel("Quantity (lessons)");
	await quantity.fill("60");
	assert.ok(await paired());
	await page.evaluate(() => document.documentElement.style.fontSize = "32px");
	assert.ok(!(await paired()));
	assert.equal(await quantity.inputValue(), "60");
	assert.ok(await quantity.evaluate(el => document.activeElement === el));
	await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
	for (const extra of [
		{ questions: [...lesson.questions, { ...lesson.questions[0], id: "Q2" }] },
		{ history: ["Check last month’s plan."] },
		{ charts: [{ id: "fees", title: "Fees", supports: ["Q1"], points: [{ label: "Pass", value: 1200 }], table: true }] },
		{ sections: [...lesson.sections, { kind: "matrix", id: "plans", title: "Terms", columns: ["A", "B"],
			rows: [{ criterion: "Students", values: ["1", "2"], decisive: true }] }] },
	]) {
		await playground.fill(JSON.stringify({ ...lesson, ...extra }));
		await page.getByText("Run", { exact: true }).press("Enter");
		assert.ok(!(await paired()), `Keep ${Object.keys(extra)[0]} full width`);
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
		assert.ok(await sample.getByRole("button", { name: "Send reply", exact: true }).isDisabled(), name);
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
	assert.equal(await panel.getByText("Send reply", { exact: true }).isDisabled(), true);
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
