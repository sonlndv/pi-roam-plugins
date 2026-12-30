import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function checkSlider(browser) {
	const page = await browser.newPage({ viewport: { width: 320, height: 720 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
	const errors = [];
	page.on("pageerror", (error) => errors.push(error.message));
	page.setDefaultTimeout(5000);
	await page.goto(pathToFileURL("dist/preview.html").href);
	await page.getByText("Edit source (ui)", { exact: true }).click();
	await page.getByLabel("Playground").fill(`$budget = 50
$notes = ""
Card("Earthrise", [
  Slider($budget, 0, 250, 5, label: "Budget ($)"),
  Metric("Impressions", fmt($budget * 100)),
  Metric("Clicks", fmt($budget * 2)),
  Metric("Progress", fmt($budget / 2) + "%"),
  Input($notes, label: "Project")
])`);
	await page.getByText("Run", { exact: true }).press("Enter");
	const frame = page.frameLocator("iframe");
	await frame.getByText("Earthrise", { exact: true }).waitFor();
	const slider = frame.getByRole("slider", { name: "Budget ($)" });
	assert.equal(await slider.count(), 1, "A budget has a named keyboard slider");
	const notes = frame.getByRole("textbox");
	await notes.fill("Unsent note");
	const amount = async (expected) => assert.equal(await slider.inputValue(), String(expected));
	await slider.focus();
	await slider.press("End");
	await amount(250);
	await slider.press("ArrowLeft");
	await amount(245);
	await slider.press("Home");
	await amount(0);
	await slider.press("ArrowRight");
	await amount(5);

	const session = await page.context().newCDPSession(page);
	await slider.evaluate((e) => e.scrollIntoView({ block: "center" }));
	const box = await slider.boundingBox();
	assert.ok(box.height >= 44);
	for (const name of ["Decrease Budget ($)", "Increase Budget ($)"]) {
		const target = await frame.getByRole("button", { name }).boundingBox();
		assert.ok(Math.min(target.width, target.height) >= 44);
	}
	const point = (fraction, dy = 0) => ({
		x: box.x + Math.max(1, Math.min(box.width - 1, fraction * box.width)),
		y: box.y + box.height / 2 + dy,
	});
	const touch = (type, ...touchPoints) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
	for (const [fraction, expected] of [[0, 0], [1, 250], [0.5, 125]]) {
		const { x, y } = point(fraction);
		await page.touchscreen.tap(x, y);
		await amount(expected);
	}
	for (const text of ["12,500", "250", "62.5%"]) await frame.getByText(text, { exact: true }).first().waitFor();
	await touch("touchStart", point(0.5));
	await touch("touchMove", point(0.8));
	await frame.getByText("20,000", { exact: true }).waitFor();
	await touch("touchEnd");
	await amount(200);
	for (const text of ["400", "100%"]) await frame.getByText(text, { exact: true }).waitFor();
	await touch("touchStart", point(0.8));
	await touch("touchMove", point(0.4));
	await frame.getByText("10,000", { exact: true }).waitFor();
	await touch("touchCancel");
	await amount(200);
	const top = await page.evaluate(() => scrollY);
	await touch("touchStart", point(0.35));
	for (let dy = 10; dy <= 100; dy += 10) await touch("touchMove", point(0.35, -dy));
	await touch("touchEnd");
	await amount(200);
	await page.waitForFunction((start) => scrollY > start + 20, top);
	await page.emulateMedia({ colorScheme: "light" });
	await page.evaluate(() => document.documentElement.style.fontSize = "32px");
	await page.waitForFunction(() => document.querySelector("iframe").clientWidth <= 260);
	await slider.evaluate(el => el.scrollIntoView({ block: "center" }));
	const large = await slider.boundingBox();
	assert.ok(large.width >= 120, "The rail remains usable at enlarged text");
	await page.touchscreen.tap(large.x + large.width / 2, large.y + large.height / 2);
	await amount(125);
	await page.touchscreen.tap(large.x + large.width * 0.8, large.y + large.height / 2);
	await amount(200);
	assert.ok(await slider.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
	await frame.getByRole("button", { name: "Increase Budget ($)" }).click();
	await amount(205);
	await frame.getByRole("button", { name: "Decrease Budget ($)" }).click();
	await amount(200);
	await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
	await page.setViewportSize({ width: 1280, height: 840 });
	await slider.press("ArrowRight");
	await amount(205);
	assert.equal(await notes.inputValue(), "Unsent note");
	await page.getByLabel("Playground").fill(`$rate = 0.2
Card("Rates", [Slider($rate, -1, 1, 0.1, label: "Rate")])`);
	await page.getByText("Run", { exact: true }).press("Enter");
	const rate = frame.getByRole("slider", { name: "Rate" });
	await rate.press("ArrowRight");
	assert.equal(await rate.inputValue(), "0.3");
	await rate.evaluate(el => document.documentElement.dir = "rtl");
	await rate.press("ArrowLeft");
	assert.equal(await rate.inputValue(), "0.4");
	await rate.evaluate(el => el.scrollIntoView({ block: "center" }));
	const rtl = await rate.boundingBox();
	await page.mouse.click(rtl.x + 1, rtl.y + rtl.height / 2);
	assert.equal(await rate.inputValue(), "1");
	await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
	await rate.press("ArrowRight");
	assert.equal(await rate.inputValue(), "0.9");
	assert.ok(await rate.evaluate(el => el.matches(":focus-visible")));
	await page.getByLabel("Playground").fill(`$odd = 2
Card("Odd", [Slider($odd, 0, 10, 3, label: "Odd amount")])`);
	await page.getByText("Run", { exact: true }).press("Enter");
	const odd = frame.getByRole("slider", { name: "Odd amount" });
	assert.equal(await odd.inputValue(), "2", "Retain a bound value between steps");
	await odd.press("End");
	assert.equal(await odd.inputValue(), "10");
	await odd.press("ArrowLeft");
	assert.equal(await odd.inputValue(), "7");
	await odd.press("PageDown");
	assert.equal(await odd.inputValue(), "4");
	await odd.press("PageUp");
	assert.equal(await odd.inputValue(), "7");
	assert.deepEqual(errors, []);
	console.log("Verified budget endpoints, live estimates, keyboard, cancellation, scrolling and retained input.");
	await page.close();
}
