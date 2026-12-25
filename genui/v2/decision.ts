import { indentLines } from "./reply-lines.ts";
import type { Decision, Fields, Reply } from "./types.ts";

export const deferrals: readonly string[] = ["Decide later", "Need more information"];
export const roundNoteKey = "round:note";

// Compare what the person sees for duplicate detection only. Recommendations
// and restored selections still have to match the original label exactly.
export function lineKey(text: string): string {
	if (text.trim() !== text || /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u.test(text)) return "";
	return text
		.replace(/\p{Default_Ignorable_Code_Point}/gu, "")
		.normalize()
		.trim()
		.replace(/\s+/gu, " ");
}

export function validateDecision(spec: Decision): string | undefined {
	const ids = new Set<string>();
	for (const q of spec.questions) {
		const id = lineKey(q.id);
		if (!id || ids.has(id)) return "Use distinct, single-line question IDs.";
		ids.add(id);
		if (!q.prompt.trim()) return `${q.id}: provide a question.`;
		const labels = new Set(deferrals);
		for (const { label } of q.options) {
			const key = lineKey(label);
			if (!key || labels.has(key)) {
				return `${q.id}: use distinct, single-line options without the built-in deferrals.`;
			}
			labels.add(key);
		}
		if (q.recommended !== undefined && !q.options.some((option) => option.label === q.recommended)) {
			return `${q.id}: the recommendation must exactly match an option label.`;
		}
	}
}

// Use the same selection for the radio group and the reply. A stale draft
// must never silently revert to a recommendation, even on an ordinary question.
export function questionDraft(q: Decision["questions"][number], fields: Fields) {
	const choiceKey = `choice:${q.id}`;
	const noteKey = `note:${q.id}`;
	const value = fields[choiceKey] ?? (q.sensitive ? undefined : q.recommended);
	const selected =
		value && (deferrals.includes(value) || q.options.some((option) => option.label === value)) ? value : "";
	return { choiceKey, noteKey, selected, note: fields[noteKey] ?? "" };
}

function appendNote(lines: string[], label: string, raw?: string) {
	const text = raw && indentLines(raw.trim());
	if (text) lines.push(`${label}: ${text}`);
}

export function decisionReply(spec: Decision, fields: Fields): Reply {
	const lines = spec.questions.length ? [indentLines(spec.title)] : [];
	let error: string | undefined;
	for (const q of spec.questions) {
		const { selected, note } = questionDraft(q, fields);
		if (!selected) {
			error ??= `Choose an answer or defer ${q.id}.`;
			continue;
		}
		const status = deferrals.includes(selected)
			? " (unresolved)"
			: q.sensitive
				? q.intent === "implementation"
					? " (implementation choice within existing authorization)"
					: " (discussion only, not authorization)"
				: "";
		lines.push(`${q.id}: ${selected}${status}`);
		appendNote(lines, "  Note", note);
	}
	appendNote(lines, "Overall", fields[roundNoteKey]);
	return { text: lines.join("\n"), error };
}
