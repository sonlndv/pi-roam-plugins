// Participate through the real signed-in Preferences section. Never seed a permissive default.
export async function allowInlineForReader(browser, open, path, settingsBase = path) {
	const setting = '[data-genui-inline-setting="preferences"]';
	await open(settingsBase + (settingsBase.includes("?") ? "&" : "?") + "modal=pi.chrome.me/inline-media");
	let chose = false;
	for (let i = 0; i < 110; i++) {
		const state = await browser.evaluate(`(() => {
			const root = document.querySelector(${JSON.stringify(setting)});
			return root?.querySelector('time') ? 'allowed' : root?.querySelector('[data-inline-display-action="allow"]') ? 'ask' : '';
		})()`);
		if (state === "allowed") { await open(path); return; }
		if (state === "ask" && !chose) {
			await browser.click(`${setting} [data-inline-display-action="allow"]`);
			chose = true;
		}
		await new Promise(resolve => setTimeout(resolve, 80));
	}
	throw new Error("Inline display was not enabled in the reader’s Preferences");
}
