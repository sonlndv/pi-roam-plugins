import { indentLines } from "./reply-lines.ts";
import { uuidv7 } from "@earendil-works/pi-roam/v1";
import { quickQuestion } from "./quick.ts";
import { offersKey } from "./legacy.ts";
import { answerDraft, answerReply } from "./answer.ts";
import { decisionReply, questionDraft, roundNoteKey } from "./decision.ts";
import { analysisReply } from "./analysis.ts";
import { planReply, researchReply } from "./reviews.ts";
import type { RoundSpec, Fields, Plan, Reply, Spec } from "./types.ts";

type Envelope = { id: string; text: string };
export type Round = {
	fields: Fields;
	revision: number;
	priorChoices?: Fields;
	previous?: Envelope;
	edit?: { base: string; text: string };
	pending?: Envelope;
	sent?: Envelope;
};

export function readFields(value: unknown): Fields {
	if (
		!value ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		!Object.values(value).every((v) => typeof v === "string")
	)
		throw new Error("Invalid saved fields.");
	return value as Fields;
}
export function readRound(value: string | null): Round {
	if (value === null) return { revision: 0, fields: {} };
	const round: Round = JSON.parse(value);
	readFields(round.fields);
	if (round.priorChoices) readFields(round.priorChoices);
	if (
		!Number.isSafeInteger(round.revision) ||
		round.revision < 0 ||
		(round.pending && round.sent) ||
		(round.edit !== undefined && (typeof round.edit.base !== "string" || typeof round.edit.text !== "string"))
	)
		throw new Error("Invalid saved round.");
	for (const item of [round.pending, round.sent, round.previous]) {
		if (
			item !== undefined &&
			(typeof item.id !== "string" || !item.id.trim() || typeof item.text !== "string" || !item.text.trim())
		)
			throw new Error("Invalid submission.");
	}
	return round;
}
// Scope fields by the original Markdown block index, never title, question ID
// alone, or the subset of controls currently visible. No cross-fence links.
export function sections(spec: RoundSpec, fields: Fields) {
	if (spec.kind !== "mixed") return [{ spec, fields, prefix: "" }];
	const scoped = new Map<string, Record<string, string>>();
	for (const [key, value] of Object.entries(fields)) {
		const prefix = key.slice(0, key.indexOf(":") + 1);
		if (!scoped.has(prefix)) scoped.set(prefix, Object.create(null));
		scoped.get(prefix)![key.slice(prefix.length)] = value;
	}
	return spec.parts.map(({ block, spec }) => {
		const prefix = `${block}:`;
		return { spec, prefix, fields: scoped.get(prefix) ?? {} };
	});
}

export function decisions(spec: RoundSpec, fields: Fields) {
	let notes = 0;
	const stale: Record<string, string> = {};
	const drafts = sections(spec, fields).flatMap(({ spec, fields, prefix }) => {
		if (spec.kind !== "answer" && spec.kind !== "decision") return [];
		const draft = spec.kind === "answer" ? answerDraft(spec, fields) : { decision: spec, fields };
		if (fields[roundNoteKey]?.trim()) notes++;
		return draft.decision.questions.map((q) => {
			const item = questionDraft(q, draft.fields);
			const choiceKey = prefix + item.choiceKey;
			if (fields[item.choiceKey] === undefined && draft.fields[item.choiceKey] === "") stale[choiceKey] = "";
			if (item.note.trim()) notes++;
			return { ...item, q, choiceKey };
		});
	});
	return { drafts, notes, stale };
}
// A failed canvas is local to this viewing device. Reconstruct the earlier
// selection from the submitted fields and original evidence, not today's
// renderer. Leave every current draft / preview validation unchanged.
function submittedSpec(spec: RoundSpec): RoundSpec {
	function original(card: Spec): Spec {
		if (card.kind !== "answer" || !card.charts?.some((c) => c.failed)) return card;
		return { ...card, charts: card.charts.map((chart) => ({ ...chart, failed: false })) };
	}
	if (spec.kind !== "mixed") return original(spec);
	return { ...spec, parts: spec.parts.map((part) => ({ ...part, spec: original(part.spec) })) };
}

export function revise(round: Round, spec?: RoundSpec): Round {
	if (!round.sent) throw new Error("No submitted answer to revise.");
	const prior = spec && decisions(submittedSpec(spec), round.fields).drafts;
	const priorChoices = prior && Object.fromEntries(prior.map(({ choiceKey, selected }) => [choiceKey, selected]));
	// Keep the exact receipt being corrected, including manual edits. Earlier
	// submissions stay in the transcript, not an unbounded private history.
	return { fields: round.fields, revision: round.revision + 1, edit: round.edit, priorChoices, previous: round.sent };
}
export function includesPlan(plan: Plan, fields: Fields) {
	if (fields["plan.review"] !== undefined) return fields["plan.review"] === "yes";
	// Empty note keys and reset dependency checks survive private draft sync.
	if (fields["plan.note"]?.trim()) return true;
	return plan.steps.some(({ id, detail }) => {
		const edit = fields[`plan.edit.${id}`];
		return fields[`plan.note.${id}`]?.trim() ||
			fields[`plan.include.${id}`] !== undefined ||
			fields[`plan.checked.${id}`] === "yes" ||
			(edit !== undefined && edit.trim() !== (detail ?? "").trim());
	});
}

function assemble(spec: RoundSpec, fields: Fields, optional = !!fields[offersKey]): Reply {
	switch (spec.kind) {
		case "mixed": {
			const replies = sections(spec, fields).map((part) => assemble(part.spec, part.fields, true));
			return {
				text: replies.map(({ text }) => text).filter(Boolean).join("\n\n"),
				error: replies.find(({ error }) => error)?.error,
			};
		}
		case "answer":
			return answerReply(spec, fields);
		case "decision":
			return decisionReply(spec, fields);
		case "analysis":
			if (optional && !fields["analysis:question"]?.trim() && !fields["analysis:context"]) return { text: "" };
			return analysisReply(spec, fields);
		case "plan":
			if (optional && !includesPlan(spec, fields)) return { text: "" };
			return planReply(spec, fields);
		case "research":
			if (optional && !Object.entries(fields).some(([key, value]) =>
				key.startsWith("research.question.") ? value.trim() : key.startsWith("research.") && value === "yes",
			)) return { text: "" };
			return researchReply(spec, fields);
	}
}
function invalidText(text: string) {
	if (text.trimStart().startsWith("/")) return "Start with a reply, not a slash command.";
	if (text.length > 32000) return "Reduce the reply to 32,000 characters.";
}

export function preview(spec: RoundSpec, round: Round) {
	// A reservation was reviewed before the first attempt. Renderer state may
	// have changed on this device; only the reserved payload can be retried.
	if (round.pending) {
		const { text } = round.pending;
		return { base: text, conflict: false, text, error: invalidText(text) };
	}
	const { text: bodyText, error } = assemble(spec, round.fields);
	const impact: string[] = [];
	if (round.priorChoices) {
		for (const { q, choiceKey, selected } of decisions(spec, round.fields).drafts) {
			if (q.affects?.length && selected && selected !== round.priorChoices[choiceKey]) {
				impact.push(`Revisit after ${q.id}: ${indentLines(q.affects.join("; "))}`);
			}
		}
	}
	const base = [bodyText, ...impact, round.fields[offersKey]].filter(Boolean).join("\n");
	const conflict = round.edit !== undefined && round.edit.base !== base;
	const body = (round.edit?.text ?? base).trim();
	const text = round.revision ? `Revision ${round.revision} · ${indentLines(spec.title)}\n${body}` : body;
	return {
		base,
		conflict,
		text,
		error:
			error ??
			(conflict
				? "Resolve the changed answers before sending."
				: !body
					? "Enter your reply."
					: invalidText(text)),
	};
}

type Commit = (before: string | null, after: string) => Promise<void>;
export type Submit = (args: { requestId: string; parts: string[]; whenBusy: "followUp" }) => Promise<void>;

// Reserve an immutable request in the person's private record BEFORE sending.
// If either acknowledgement is lost, an explicit retry uses the same worker
// idempotency key and payload. No effect, model turn or iframe can initiate this.
export async function deliver(
	spec: RoundSpec,
	saved: string | null,
	commit: Commit,
	send: Submit,
	quick?: { choice: string; standalone: boolean },
) {
	const round = readRound(saved);
	if (quick) {
		const q = quickQuestion(spec, round, quick.standalone)?.question;
		if (!q || !q.options.some(({ label }) => label === quick.choice)) throw new Error("Review the reply first.");
		// Save this deliberate selection and reserve its request in the same compare-and-swap.
		round.fields = { [questionDraft(q, round.fields).choiceKey]: quick.choice };
	}
	if (round.sent) throw new Error("Already submitted.");
	const { text, error } = preview(spec, round);
	if (error) throw new Error(error);
	const envelope = round.pending ?? { id: `genui:${uuidv7()}`, text };
	const reserved = round.pending ? saved! : JSON.stringify({ ...round, pending: envelope });
	await commit(saved, reserved);
	await send({ requestId: envelope.id, parts: [envelope.text], whenBusy: "followUp" });
	await commit(reserved, JSON.stringify({ ...round, pending: undefined, sent: envelope }));
}
