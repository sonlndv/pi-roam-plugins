import { indentLines } from "./reply-lines.ts";
import { contributions, labelled, validateItems, validateValues } from "./contributions.ts";
import { decisionReply, deferrals, lineKey, questionDraft, validateDecision } from "./decision.ts";
import { chartStatus, validateMatrix, withoutEvidence } from "./evidence.ts";
import type { Answer, Comparison, CostRule, Decision, Estimate, Fields, Reply } from "./types.ts";

export const quantityLimit = 1_000_000;
export const dollars = (amount: number) => `$${amount.toLocaleString("en-US")}`;

// Rules form a fixed chain: question → comparison → estimate. There is
// no lookup by title, inferred option order or evaluation of expressions.
function lowerCost(rule: CostRule, fixed: number, source: Estimate, fields: Fields) {
	const { total } = estimateDraft(source, fields);
	if (total === undefined) {
		return {
			recommended: undefined,
			reason: `Unknown cost. If ${source.unit} × ${dollars(source.rate)} is below ${dollars(fixed)}, ${rule.estimateOption} costs less; above it, ${rule.fixedOption} costs less.`,
		};
	}
	if (total === fixed) return { recommended: undefined, reason: `Both cost ${dollars(fixed)}.` };
	const recommended = total < fixed ? rule.estimateOption : rule.fixedOption;
	const other = total < fixed ? rule.fixedOption : rule.estimateOption;
	return {
		recommended,
		reason: `${recommended} costs less: ${dollars(Math.min(total, fixed))} < ${dollars(Math.max(total, fixed))} for ${other}.`,
	};
}

export function answerDraft({ kind, sections, rules, charts, ...rest }: Answer, fields: Fields) {
	const next = { ...fields };
	const missing = charts?.filter((chart) => !chartStatus(chart).supported);
	const questions = rest.questions.map((q) => {
		const lost = missing?.filter((chart) => chart.supports.includes(q.id));
		const rule = rules?.find((r) => r.question === q.id);
		if (lost?.length) {
			// Persist the same invalidation as a changed rule, never the local
			// renderer failure. A restored chart must not answer for the reader.
			if (!q.sensitive && (rule || q.recommended)) next[questionDraft(q, fields).choiceKey] ??= "";
			return withoutEvidence(q, fields, lost.map((chart) => chart.title));
		}
		if (!rule) return q;
		const comparison = sections.find((s): s is Comparison => s.kind === "comparison" && s.id === rule.comparison)!;
		const source = sections.find((s): s is Estimate => s.kind === "estimate" && s.id === comparison.estimate)!;
		const initial = lowerCost(rule, comparison.fixed, source, {});
		const { recommended, reason } = lowerCost(rule, comparison.fixed, source, fields);
		const { choiceKey, selected } = questionDraft(q, fields);
		const changed = initial.recommended !== recommended;
		// Missing means untouched. Persist an empty selection with the input
		// change so restoring the initial cost cannot resurrect its default.
		if (changed) next[choiceKey] ??= "";
		let review = next[choiceKey] === "" ? " Choose again or defer." : "";
		if (selected && !deferrals.includes(selected)) {
			review = selected === recommended ? ` Your choice: ${selected}.` : ` Your choice stays ${selected}.`;
		}
		return { ...q, recommended, reason: `${changed ? "Advice changed: " : ""}${reason}${review}` };
	});
	const decision: Decision = { ...rest, kind: "decision", questions };
	return { decision, fields: next };
}

export function validateAnswer(spec: Answer) {
	if (!lineKey(spec.title)) return "Use a single-line answer title.";
	const ids = new Map(spec.sections.map((section) => [section.id, section.kind]));
	if (ids.size !== spec.sections.length) return "Use distinct section IDs.";
	for (const section of spec.sections) {
		if (section.kind === "matrix") {
			const error = validateMatrix(section);
			if (error) return `${section.id}: ${error}`;
			continue;
		}
		if (section.kind !== "estimate" && section.kind !== "comparison") {
			const error = section.kind === "analysis" ? validateValues(section, section) : validateItems(section);
			if (error) return `${section.id}: ${error}`;
			continue;
		}
		if (!lineKey(section.title) || !lineKey(section.kind === "estimate" ? section.unit : section.fixedLabel)) {
			return `${section.id}: use single-line labels.`;
		}
		if (section.kind === "comparison" && ids.get(section.estimate) !== "estimate") {
			return `${section.id}: link to an estimate in this answer.`;
		}
	}
	const chartIds = new Set<string>();
	for (const chart of spec.charts ?? []) {
		if (ids.has(chart.id) || chartIds.has(chart.id)) return "Use distinct chart and section IDs.";
		chartIds.add(chart.id);
		if (!lineKey(chart.title)) return "Use a single-line chart title.";
		if (new Set(chart.supports).size !== chart.supports.length ||
			chart.supports.some((id) => !spec.questions.some((q) => q.id === id))) {
			return `${chart.id}: link to distinct questions in this answer.`;
		}
	}
	const seen = new Set<string>();
	for (const rule of spec.rules ?? []) {
		const q = spec.questions.find((question) => rule.question === question.id);
		if (!q || seen.has(rule.question) || q.recommended || q.reason) {
			return "Use one rule per existing question, without static advice.";
		}
		seen.add(q.id);
		if (ids.get(rule.comparison) !== "comparison") return `${q.id}: link to a comparison.`;
		const labels = new Set(q.options.map((o) => o.label));
		if (rule.estimateOption === rule.fixedOption || !labels.has(rule.estimateOption) || !labels.has(rule.fixedOption)) {
			return `${q.id}: match two distinct option labels.`;
		}
	}
	return validateDecision({ ...spec, kind: "decision" });
}

// All linked views read the same private input. Only an explicit inclusion
// writes the separately keyed snapshot used by the reply.
export function estimateDraft(section: Estimate, fields: Fields) {
	const quantityKey = `quantity:${section.id}`;
	const raw = fields[quantityKey] ?? String(section.quantity ?? "");
	const quantity = /^\d{1,7}$/.test(raw) ? Number(raw) : NaN;
	const total = quantity <= quantityLimit ? quantity * section.rate : undefined;
	const formula =
		total === undefined ? undefined : `${quantity} ${section.unit} × ${dollars(section.rate)} = ${dollars(total)}`;
	return { quantityKey, raw, total, formula };
}

export function answerReply(spec: Answer, fields: Fields): Reply {
	const draft = answerDraft(spec, fields);
	const decision = decisionReply(draft.decision, draft.fields);
	const lines = [decision.text];
	let error = decision.error;
	for (const section of spec.sections) {
		if (section.kind === "comparison" || section.kind === "matrix") continue;
		const items = contributions(section, fields);
		for (const { entry, label } of labelled(items)) {
			lines.push(label);
			const note = entry.note && indentLines(entry.note.trim());
			if (note) lines.push(`  Note: ${note}`);
			else if (section.kind === "plan") error ??= `Add a comment on ${entry.item} or remove the context.`;
		}
	}
	return { error, text: lines.join("\n") };
}
