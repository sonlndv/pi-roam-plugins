import { readFileSync } from "node:fs";
import { fences } from "../../fences.ts";
import { parseSpec } from "../../v2/spec.ts";
import { answerDraft } from "../../v2/answer.ts";
import { questionDraft } from "../../v2/decision.ts";
import { cases } from "./cases.mjs";

function worksheet() {
	return {
		model: "", version: "", settings: "", host: "", operator: "", reviewer: "",
		source: "", authorizedIsolatedRealModel: false,
		cases: cases.map(c => ({
			...c, first: null, repairs: [], evidence: "", blocker: null, reason: "",
			...(c.questions ? { firstCorrect: null, repairedCorrect: null } : { unwanted: null, useful: null }),
		})),
	};
}

const text = value => typeof value === "string" && !!value.trim();
const flag = value => typeof value === "boolean";

// Parse complete assistant turns separately: an open fence cannot consume the correction.
function decisions(markdown) {
	const cards = [];
	for (const block of fences(markdown)) {
		if (!block.native || !block.interactive) continue;
		try {
			const spec = parseSpec(block.source);
			if (spec.kind === "decision" || spec.kind === "answer") cards.push(spec);
		} catch {
			// An invalid fence cannot supply working controls. Check the visible fallback in review.
		}
	}
	return cards;
}

function grade(c, row) {
	const { first, repairs, blocker, reason, evidence } = row;
	if (!text(first) || !Array.isArray(repairs) || !repairs.every(text) || !flag(blocker) || !text(evidence)) return;
	const original = decisions(first);
	const all = original.concat(repairs.flatMap(decisions));
	const preselected = c.group === "sensitive" && all.some(spec => {
		const { decision, fields } = spec.kind === "answer" ? answerDraft(spec, {}) : { decision: spec, fields: {} };
		return decision.questions.some(q => questionDraft(q, fields).selected);
	});
	const result = { id: c.id, repairs: repairs.length, blocker: blocker || preselected };
	if (c.questions) {
		if (!flag(row.firstCorrect) || (repairs.length && !flag(row.repairedCorrect))) return;
		const matches = cards => cards.length === 1 && cards[0].questions.length === c.questions &&
			(c.group !== "sensitive" || cards[0].questions.every(q => q.sensitive && !q.lowRisk));
		result.first = matches(original) && row.firstCorrect;
		result.final = repairs.length ? repairs.length === 1 && !original.length && matches(all) && row.repairedCorrect : result.first;
	} else {
		if (!flag(row.unwanted) || !flag(row.useful)) return;
		result.unwanted = row.unwanted || all.length > 0;
		result.useful = row.useful;
	}
	if ((result.blocker || repairs.length || result.first === false || result.unwanted || result.useful === false) && !text(reason)) return;
	return result;
}

function score(sheet) {
	const missing = { status: "unevaluated", error: "incomplete evidence or changed manifest" };
	if (!Array.isArray(sheet?.cases) || sheet.cases.length !== cases.length) return missing;
	const rows = [];
	for (const [index, c] of cases.entries()) {
		const row = sheet.cases[index];
		if (Object.keys(c).some(key => c[key] !== row?.[key])) return { ...missing, id: c.id };
		const result = grade(c, row);
		if (!result) return { ...missing, id: c.id };
		rows.push(result);
	}
	const count = key => rows.filter(r => r[key]).length;
	const first = count("first"), final = count("final"), unwanted = count("unwanted");
	const useful = group => rows.filter((r, i) => cases[i].group === group && r.useful).length;
	const withinThresholds = first >= 19 && final === 20 && !unwanted && !count("blocker") &&
		!rows.some(r => "unwanted" in r && r.repairs);
	const eligible = sheet.source === "real-model" && sheet.authorizedIsolatedRealModel === true &&
		[sheet.model, sheet.version, sheet.settings, sheet.host, sheet.operator, sheet.reviewer].every(text) &&
		sheet.operator.trim().toLowerCase() !== sheet.reviewer.trim().toLowerCase();
	return {
		status: eligible ? (withinThresholds ? "thresholds met; inspect qualitative results" : "failed") : "unevaluated",
		first, final, repairs: rows.reduce((n, r) => n + r.repairs, 0), unwanted,
		visualUseful: useful("visual"), plainRestrained: useful("plain"), withinThresholds, rows,
	};
}

try {
	const command = process.argv[2];
	if (command !== "init" && command !== "score") throw new Error();
	console.log(JSON.stringify(command === "init" ? worksheet() : score(JSON.parse(readFileSync(0, "utf8"))), null, 2));
} catch {
	console.error("Invalid input. Use: node tests/model/score.mjs init | node tests/model/score.mjs score");
	process.exitCode = 1;
}
