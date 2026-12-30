import { test, expect } from "vitest";
import { samples } from "../v2/samples.ts";
import { parseSpec } from "../v2/spec.ts";
import { preview, readRound } from "../v2/round.ts";
import { examples } from "../dist/examples.ts";
import { authored, extension } from "./authored.mjs";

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

test("the agent can find every gallery key, without retrieving source or echoing search text", async () => {
	const lookup = extension().tools.find(t => t.name === "son__genui__catalog");
	expect(lookup).toBeDefined();
	const search = async query => (await lookup.execute({ query })).structuredOutput;
	const { catalog } = await import("../catalog.ts");
	const keys = [...Object.keys(samples), ...Object.keys(examples)];
	expect(keys).toHaveLength(109);
	expect(new Set(keys).size).toBe(109);
	expect(catalog.map(item => item.key).sort()).toEqual(keys.sort());
	for (const entry of catalog) {
		const { key, title, format, capability, intent } = entry;
		expect(title && intent).toBeTruthy();
		expect(format).toBe(Object.hasOwn(samples, key) ? "JSON" : "ui");
		expect((await search(key))[0]).toEqual({ key, title, format, capability, intent });
	}
	expect((await search("connected answer"))[0].capability).toBe("Native reply");
	for (const query of ["BUTTON", "Findings", "Findings-ship"]) {
		expect((await search(query))[0].capability).toBe("Compatibility");
	}
	expect((await search("Slider"))[0].capability).toBe("Local visual");
	expect((await search("chart"))[0].key).toBe("Chart");
	expect(await search("local visual")).toHaveLength(8);
	expect(await search("   ")).toEqual([]);
	const miss = await lookup.execute({ query: "nonexistent```component" });
	expect(miss.structuredOutput).toEqual([]);
	expect(JSON.stringify(miss)).not.toContain("nonexistent");
});

test("Acceptance and Provenance keep their original examples and show illustrations in separate comparisons", async () => {
	const { readFile } = await import("node:fs/promises");
	for (const key of ["Acceptance-evidence", "Provenance-deploy"]) {
		const original = (await readFile(`node_modules/paseo-plugin-genui/gallery/${key}.ui`, "utf8")).trim();
		expect(examples[key].startsWith(original)).toBe(true);
		expect(examples[key].slice(original.length)).toMatch(/^\s*Compare\(.*Illustration/s);
	}
});
