import { expect, test } from "vitest";
import { fences, matches } from "../fences.ts";
const code = (lang, source) => "```" + lang + "\n" + source + "\n```";
test("native decision after a rendered Pele diagram never replaces an identical JSON example", () => {
	const blocks = fences(
		[code("json", "{}"), code("mermaid", "flowchart TD"), code("genui", "{}"), code("ui", 'Text("ok")')].join("\n"),
	);
	expect(matches(blocks, ["{}", "{}", 'Text("ok")'])).toEqual([
		{ index: 1, block: 2 },
		{ index: 2, block: 3 },
	]);
	expect(matches(blocks, ["{}", "flowchart TD", "{}", 'Text("ok")'])).toEqual([
		{ index: 2, block: 2 },
		{ index: 3, block: 3 },
	]);
	expect(matches(blocks, ["{}", 'Text("ok")'])).toEqual([{ index: 1, block: 3 }]);
	expect(fences("```genui\n{}")[0].interactive).toBe(false);
});

test("a late verified decision survives ambiguous, missing and incomplete neighbors without borrowing their slots", () => {
	const early = Array(6).fill('Text("Detail")');
	const decision = JSON.stringify({ kind: "decision" });
	const blocks = fences([
		...early.map(source => code("ui", source)),
		code("js", "same"),
		code("ui", "same"),
		code("ui", "missing"),
		code("genui", decision),
		"```ui\nunfinished",
	].join("\n\n"));
	expect(matches(blocks, [...early, "same", null, decision, "unfinished", "unrelated"])).toEqual([
		...early.map((_, i) => ({ index: i, block: i })),
		{ index: 8, block: 9 },
	]);
});

test("duplicate answer owners cannot alias the same private draft even with distinct sources", () => {
	const first = JSON.stringify({ kind: "answer", title: "First" });
	const second = JSON.stringify({ kind: "answer", title: "Second" });
	const blocks = (sources) => fences(sources.map((source) => code("genui", source)).join("\n\n"));
	expect(matches(blocks([first]), [first])).toEqual([{ index: 0, block: 0 }]);
	for (const duplicate of [first, second]) {
		const sources = [first, "{}", duplicate];
		expect(matches(blocks(sources), sources)).toEqual([{ index: 1, block: 1 }]);
	}
});

test("root code positions preserve Markdown boundaries and distinct occurrences", () => {
	const source = '{"kind":"image","path":"/fixture/image.png","label":"Illustration"}';
	const image = code("genui-media", source);
	const blocks = fences([
		image,
		image,
		"Prose between images.",
		"## Heading",
		image.replace(/^/gm, "> "),
		"- Item\n\n" + image.replace(/^/gm, "  "),
		code("mermaid", "flowchart TD"),
		image,
		code("json", source),
		"```genui-media\n" + source,
	].join("\n\n"));
	expect(blocks.map(block => [block.source, block.rootIndex])).toEqual([
		[source, 0],
		[source, 1],
		[source, undefined],
		[source, undefined],
		["flowchart TD", undefined],
		[source, 7],
		[source, 8],
		[source, 9],
	]);
	for (const block of blocks.slice(2, 5)) expect(block).not.toHaveProperty("rootIndex");
	expect(blocks[7].media).toBeUndefined();
});

test("media matches its own closed fence and does not affect the decision count", () => {
	const media = '{"kind":"image","path":"/fixture/image.png","label":"Illustration"}';
	const decision = '{"kind":"decision"}';
	const blocks = fences([code("json", media), code("genui-media", media), code("genui", decision)].join("\n\n"));
	expect(blocks.filter(block => block.interactive)).toHaveLength(1);
	expect(matches(blocks, [media, media, decision])).toEqual([{ index: 1, block: 1 }, { index: 2, block: 2 }]);
	expect(matches(blocks, [media, decision])).toEqual([{ index: 1, block: 2 }]);
	expect(fences("```genui-media\n" + media)[0].media).toBeUndefined();
});
