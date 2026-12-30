import { lineKey } from "./decision.ts";
import type { Round } from "./round.ts";
import type { RoundSpec } from "./types.ts";

export function inlineDecision(spec: RoundSpec, standalone: boolean) {
	if (standalone && spec.kind === "decision" && spec.questions.length === 1) return spec;
}

// A pristine standalone choice only. Even an empty note editor is draft intent.
export function quickQuestion(card: RoundSpec, round: Round, standalone: boolean) {
	const spec = inlineDecision(card, standalone);
	if (!spec) return;
	if (round.sent || round.pending || round.revision || round.edit || Object.keys(round.fields).length) return;
	if (spec.context || spec.history?.length || !lineKey(spec.title) || spec.title.startsWith("/")) return;
	const [q] = spec.questions;
	if (q.lowRisk !== true || q.sensitive || q.affects?.length || q.context || !lineKey(q.prompt)) return;
	if (q.options.length > 3 || q.options.some(({ label, detail }) => detail || label.length > 32)) return;
	return { title: spec.title, question: q };
}
