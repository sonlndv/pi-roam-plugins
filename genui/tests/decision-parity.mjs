import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { PHONE } from "@earendil-works/pi-roam/v1/testing";
import { chromium } from "playwright-core";
import { samples } from "../v2/samples.ts";
import { startCard } from "./native-interaction.mjs";

function typography(root) {
	return ["strong", "span", "button"].map(selector => {
		const { fontFamily, fontSize, lineHeight } = getComputedStyle(root.querySelector(selector));
		return { fontFamily, fontSize, lineHeight };
	});
}

async function checkDeferral(page, preview, b, panel, wait) {
	const selected = `${panel}.querySelector('[role=radio][aria-checked=true]')`;
	const focused = () => Promise.all([
		preview.getByRole("radio", { checked: true }).evaluate(el => el === document.activeElement),
		b.evaluate(`${selected}===document.activeElement`),
	]);
	assert.ok(await preview.locator('input[value="Decide later"]').isChecked());
	assert.deepEqual(await focused(), [true, true], "Deferral focus in preview and chat");
	for (const [key, code, label] of [["ArrowDown", 40, "Need more information"], ["ArrowUp", 38, "Decide later"]]) {
		await page.keyboard.press(key);
		for (const type of ["keyDown", "keyUp"]) {
			await b.call("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code });
		}
		await wait(`${panel}.querySelector('input[value="${label}"]').checked`);
		assert.ok(await preview.locator(`input[value="${label}"]`).isChecked());
		assert.deepEqual(await focused(), [true, true]);
	}
}

export async function decisionParity(args) {
	const { wait } = args;
	const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_BIN ?? "/usr/bin/chromium" });
	try {
		const viewport = { width: 320, height: 760 };
		await args.t.browser.size({ ...PHONE, ...viewport });
		const page = await browser.newPage({ viewport, forcedColors: "active" });
		page.setDefaultTimeout(5000);
		const errors = [];
		page.on("pageerror", error => errors.push(error.message));
		await page.route(/^https?:/, route => {
			errors.push("External preview request");
			return route.abort();
		});
		await page.goto(pathToFileURL("dist/preview.html").href);
		await page.getByLabel("Example", { exact: true }).click();
		await page.getByRole("option", { name: "Quick choice", exact: true }).click();
		const spec = JSON.parse(samples["Quick choice"]);
		const prompt = spec.questions[0].prompt;
		const quick = page.getByRole("group", { name: prompt });
		const preview = page.getByRole("dialog", { name: spec.title });
		const button = (root, name) => root.getByRole("button", { name, exact: true });
		const note = "Kiểm tra tất cả các số liệu trước khi gửi. ".repeat(5).trim();
		for (const action of ["Add note", "Decide later"]) {
			const { b, panel, click, synced, replies, fill } = await startCard(args, spec);
			const live = `document.querySelector('[role="group"][aria-label="${prompt}"]')`;
			await wait(`innerWidth===320 && ${live} && !${live}.querySelector('button').disabled`);
			assert.deepEqual(await quick.evaluate(typography), await b.evaluate(`(${typography})(${live})`),
				"The standalone example uses Pi's UI font and semantic sizes");
			assert.ok(await page.evaluate(async () => (await document.fonts.load('16px "Niphra Sans"')).length > 0));
			assert.deepEqual(await quick.getByRole("button").allTextContents(),
				await b.evaluate(`[...${live}.querySelectorAll('button')].map(el=>el.textContent)`));
			for (const name of ["Send Yes", "Send No"]) assert.ok(await button(quick, name).isDisabled());
			await button(quick, action).press("Enter");
			await b.evaluate(`[...${live}.querySelectorAll('button')].find(el=>el.textContent.trim()==='${action}').focus()`);
			await b.enter();
			await wait(`${panel} && ${synced}`);
			await preview.waitFor();
			assert.ok(await button(preview, "Send reply").isDisabled());
			assert.equal(await preview.getByRole("group", { name: "Round summary" }).count(), 0);
			assert.doesNotMatch(await preview.innerText(), /Add overall note|Review reply/);
			assert.match(await preview.innerText(), /Preview only/);
			if (action === "Add note") {
				const field = preview.getByLabel("Note for Q1");
				assert.ok(await field.evaluate(el => el === document.activeElement));
				const liveField = `${panel}.querySelector('[aria-label="Note for Q1"]')`;
				assert.ok(await b.evaluate(`${liveField}===document.activeElement`), "Live note receives focus before typing");
				await field.fill(note);
				await fill(liveField, note);
			} else await checkDeferral(page, preview, b, panel, wait);
			await button(preview, "Preview reply").click();
			await click("Preview reply");
			const expected = `${spec.title}\nQ1: ${action === "Add note" ? `Yes\n  Note: ${note}` : "Decide later (unresolved)"}`;
			assert.equal(await preview.getByRole("group", { name: "Reply preview" }).locator("pre").textContent(), expected);
			assert.equal(await b.evaluate(`${panel}.querySelector('[role="group"] pre').textContent`), expected);
			assert.ok(await preview.evaluate(el => el.scrollWidth <= el.clientWidth));
			assert.ok(await b.evaluate(`${panel}.scrollWidth<=${panel}.clientWidth`));
			assert.match(await preview.ariaSnapshot(), /button "Send reply" \[disabled\]/);
			await button(page, "Restart").click();
			await quick.waitFor();
			assert.equal(await preview.count(), 0);
			assert.equal(await b.evaluate(`${panel}.querySelector('[role="group"] pre').textContent`), expected);
			await wait(synced);
			await b.reload();
			await wait(action === "Add note"
				? `${panel}?.querySelector('textarea')?.value===${JSON.stringify(note)}`
				: `${panel}?.querySelector('input[value="Decide later"]')?.checked`);
			assert.ok(await b.evaluate(`!${panel}.contains(document.activeElement)`), "Restoring a draft does not move focus");
			assert.deepEqual(await replies(), []);
		}
		assert.deepEqual(errors, []);
		console.log("Verified 320px typography, note and deferral focus, arrow keys, no focus on reload, forced colors, no delivery and isolated Restart.");
	} finally {
		await browser.close();
	}
}
