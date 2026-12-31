import { type BlockNode, parse } from "@earendil-works/elanor-markdown/core";

// Use the transcript's Markdown parser. Keep every code block in the index:
// a JavaScript snippet can have exactly the same text as a later UI block.
export function fences(markdown: string) {
	const result: { source: string; native: boolean; interactive: boolean; media?: boolean; rootIndex?: number }[] = [];
	function visit(nodes: readonly BlockNode[], root = false) {
		for (const [index, node] of nodes.entries()) {
			if (node.type === "list") for (const item of node.children) visit(item.children);
			if (node.type === "blockquote") visit(node.children);
			if (node.type === "diagram") result.push({ source: node.source, native: false, interactive: false });
			if (node.type === "codeBlock") {
				const native = node.language === "genui";
				result.push({
					source: node.code,
					native,
					...(root ? { rootIndex: index } : {}),
					...(node.language === "genui-media" && !node.open && node.code.trim() ? { media: true } : {}),
					interactive: (native || node.language === "ui") && !node.open && !!node.code.trim(),
				});
			}
		}
	}
	visit(parse(markdown), true);
	return result;
}

// Ownership hints only; always parseSpec before mounting an editor.
export function nativeKind(source: string) {
	if (source.length > 1024 * 1024) return;
	try {
		const kind = JSON.parse(source)?.kind;
		if (typeof kind === "string") return kind;
	} catch {
		// Invalid JSON has no owner. Let the native parser show its diagnostic.
	}
}

// Pele may render a diagram without a code snippet. Match by exact source and
// occurrence, but never guess which occurrence survived an ambiguous render.
export function matches(blocks: ReturnType<typeof fences>, snippets: (string | null)[]) {
	const indices = new Map<string, number[]>();
	const totals = new Map<string, number>();
	// One private answer record cannot have two owners. Count claims even
	// when one snippet is missing from the DOM.
	const claims = new Set<number>();
	for (const [i, { source, native, interactive }] of blocks.entries()) {
		totals.set(source, (totals.get(source) ?? 0) + 1);
		if (interactive && native && nativeKind(source) === "answer") claims.add(i);
	}
	snippets.forEach((source, i) => {
		if (source === null) return;
		if (!indices.has(source)) indices.set(source, []);
		indices.get(source)!.push(i);
	});
	const out: { index: number; block: number }[] = [];
	const seen = new Map<string, number>();
	for (const [block, { source, interactive, media }] of blocks.entries()) {
		const positions = indices.get(source);
		const n = seen.get(source) ?? 0;
		seen.set(source, n + 1);
		if (claims.size > 1 && claims.has(block)) continue;
		if ((interactive || media) && positions && positions.length === totals.get(source)) out.push({ index: positions[n], block });
	}
	return out;
}
