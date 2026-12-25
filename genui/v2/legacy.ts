import { nativeKind } from "../fences.ts";
import type { Decision } from "./types.ts";

// Internal only. The model-facing schema still requires at least one question.
export const cardReply: Decision = { kind: "decision", title: "Card reply", questions: [] };
export const offersKey = "legacy:offers";
export type Collect = (from: HTMLElement, text: string) => string | undefined;

// Evaluate ownership on the whole finished answer, not just mounted cards.
// A missing, paged-out or ambiguous native owner never becomes a new draft.
export function legacyOwner(blocks: readonly { source: string; native: boolean; interactive: boolean }[]) {
	if (!blocks.some((block) => block.interactive && !block.native)) return;
	const native: number[] = [];
	const decisions: number[] = [];
	for (const [index, block] of blocks.entries()) {
		if (!block.interactive || !block.native) continue;
		native.push(index);
		const kind = nativeKind(block.source);
		if (!kind) return;
		if (kind === "decision" || kind === "answer") decisions.push(index);
	}
	if (!native.length) return "legacy";
	if (native.length === 1) return native[0];
	if (decisions.length === 1) return decisions[0];
}
