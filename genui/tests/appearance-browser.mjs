// Regression at the actual sandbox boundary. Use the Appearance plugin's token
// contract rather than requiring a second plugin installed in the test host.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkAppearance(browser) {
	const page = await browser.newPage({ colorScheme: "dark" });
	page.setDefaultTimeout(3000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto(pathToFileURL("dist/preview.html").href);
	await page.addStyleTag({
		content: `
   html:root { color-scheme: light dark; }
   html:root[data-son-appearance-palette="obsidian"] {
     --semantic-color-background-canvas: light-dark(#ffffff, #000000);
     --semantic-color-text-primary: light-dark(#192431, #f0f4f7);
     --semantic-color-text-secondary: light-dark(#4f6073, #abb2ba);
     --semantic-color-background-surface: light-dark(#f5f7fa, #0c121a);
   }
   html:root[data-son-appearance-palette="paper"] {
     --semantic-color-background-canvas: light-dark(#fcf7eb, #211e1a);
     --semantic-color-text-primary: light-dark(#30281e, #f7ecd9);
   }
   html:root[data-son-appearance-ui="geist"] { --semantic-font-family-ui: "Roam Geist", sans-serif; }
   html:root[data-son-appearance-code="geist-mono"] { --semantic-font-family-code: "Roam Geist Mono", monospace; }
 `,
	});
	const setChoice = (key, value) =>
		page.evaluate(
			([key, value]) => document.documentElement.setAttribute("data-son-appearance-" + key, value),
			[key, value],
		);
	await setChoice("palette", "obsidian");
	await page.getByText("Edit source (ui)", { exact: true }).click();
	await page.getByLabel("Playground").fill(`$choice = "Yes"
$notes = ""
Card("Ready for implementation", [Radio($choice, ["Yes", "No"], label: "Proceed?"), TextArea($notes, label: "Instructions"), Button("Check reply", Send($choice + ": " + $notes))])`);
	await page.getByText("Run", { exact: true }).press("Enter");
	const frame = page.frameLocator("iframe");
	const title = frame.getByText("Ready for implementation", { exact: true });
	await title.waitFor();
	async function check(fg, bg) {
		const actual = await title.evaluate(
			async (element, [fg, bg]) => {
				for (let attempt = 0; attempt < 45; attempt++) {
					const text = getComputedStyle(element).color;
					const canvas = getComputedStyle(document.body).backgroundColor;
					if ((text === fg && canvas === bg) || attempt === 44) return [text, canvas];
					await new Promise(requestAnimationFrame);
				}
			},
			[fg, bg],
		);
		assert.deepEqual(actual, [fg, bg], "Card title and canvas must follow the active scheme");
	}
	await check("rgb(240, 244, 247)", "rgb(0, 0, 0)");
	await frame.getByText("No", { exact: true }).click();
	await frame.locator("textarea").fill("Giữ nguyên");
	await setChoice("palette", "paper");
	await check("rgb(247, 236, 217)", "rgb(33, 30, 26)");
	await page.emulateMedia({ colorScheme: "light" });
	await check("rgb(48, 40, 30)", "rgb(252, 247, 235)");
	await setChoice("palette", "obsidian");
	await check("rgb(25, 36, 49)", "rgb(255, 255, 255)");
	await setChoice("ui", "geist");
	await setChoice("code", "geist-mono");
	const fonts = await title.evaluate(async (element) => {
		for (let i = 0; i < 45 && !getComputedStyle(element).fontFamily.includes("Roam Geist"); i++)
			await new Promise(requestAnimationFrame);
		const loaded = await Promise.all(
			["Roam Geist", "Roam Geist Mono"].map(
				async (name) => (await document.fonts.load(`16px "${name}"`)).length > 0,
			),
		);
		return [
			getComputedStyle(element).fontFamily.includes("Roam Geist"),
			getComputedStyle(document.body).getPropertyValue("--mono").includes("Roam Geist Mono"),
			...loaded,
		];
	});
	assert.deepEqual(fonts, [true, true, true, true], "Both chosen fonts must be usable inside the opaque frame");
	await frame.getByText("Check reply", { exact: true }).click();
	await page.getByText("No: Giữ nguyên", { exact: true }).waitFor();
	assert.deepEqual(errors, []);
	console.log("Verified legacy card visibility and preserved selection and note across appearance changes.");
	await page.close();
}
