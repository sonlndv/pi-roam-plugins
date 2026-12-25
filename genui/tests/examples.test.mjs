import { test, expect } from "vitest";
import { samples } from "../v2/samples.ts";
import { parseSpec } from "../v2/spec.ts";
import { preview, readRound } from "../v2/round.ts";
import { authored } from "./authored.mjs";

test("the gallery preserves the four standalone examples and demonstrates quick and connected replies", async () => {
	const cards = Object.values(samples).map(parseSpec);
	expect(cards.map((c) => c.kind)).toEqual(["decision", "plan", "research", "analysis", "decision", "answer"]);
	expect(preview(cards[0], readRound(null)).text).toContain("Q1: Yes");
	const [quick, connected] = cards.slice(4);
	for (const card of [quick, connected]) {
		const block = await authored(card);
		expect(parseSpec(block.split("\n")[1])).toEqual(card);
	}
	expect(quick.questions).toMatchObject([{ lowRisk: true }]);
	expect(preview(connected, readRound(null)).text).toBe("Lesson plans\nQ1: Pay per lesson");
});

test("the playground shows quick actions but cannot send", async () => {
	const { renderToStaticMarkup } = await import("react-dom/server");
	const { createElement } = await import("react");
	const { Playground } = await import("../v2/playground.tsx");
	const html = renderToStaticMarkup(createElement(Playground, { source: samples["Quick choice"] }));
	expect(html).toMatch(/<button[^>]*disabled[^>]*>[^<]*Send Yes/);
	expect(html).toContain("Preview only");
});
