import { expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { worksheet, score } from "./model/scoring.mjs";

function cli(command, input) {
	const result = spawnSync(process.execPath, ["tests/model/score.mjs", command], {
		input: JSON.stringify(input), encoding: "utf8",
	});
	expect(result.status, result.stderr).toBe(0);
	return JSON.parse(result.stdout);
}

test("the CLI still initializes and scores a worksheet over JSON", () => {
	const sheet = cli("init");
	expect(sheet).toEqual(worksheet());
	expect(cli("score", sheet)).toEqual(score(sheet));
});

test("the local worksheet fixes 20 choices, ten insights and ten restraint cases before generation", () => {
	const sheet = worksheet();
	expect(sheet.cases).toHaveLength(40);
	for (const [group, count] of Object.entries({ yes: 4, ordinary: 4, sensitive: 4, grill: 4, mixed: 4, visual: 10, plain: 10 })) {
		expect(sheet.cases.filter(row => row.group === group)).toHaveLength(count);
	}
	for (const key of ["id", "prompt"]) expect(new Set(sheet.cases.map(row => row[key])).size).toBe(40);
	for (const row of sheet.cases) {
		expect(row.expected).toBeTruthy();
		expect(row.first).toBeNull();
	}
});

function card(questions = 1, sensitive = false) {
	return "```genui\n" + JSON.stringify({ kind: "decision", title: "Example", questions:
		Array.from({ length: questions }, (_, i) => ({ id: `Q${i}`, prompt: "Continue?", sensitive,
			options: [{ label: "Yes" }, { label: "No" }] })) }) + "\n```";
}

// Synthetic inputs exercise arithmetic only, never evidence of model behavior.
function synthetic() {
	const sheet = worksheet();
	for (const c of sheet.cases) {
		Object.assign(c, { evidence: "Synthetic observation", blocker: false, reason: "Test fixture" });
		if (c.questions) Object.assign(c, { first: card(c.questions, c.group === "sensitive"), firstCorrect: true });
		else Object.assign(c, { first: "Sample", useful: true, unwanted: false });
	}
	return sheet;
}

test("a mixed answer followed by one correction is not first-attempt credit or a real-model pass", () => {
	const sheet = synthetic();
	const mixed = sheet.cases.find(c => c.group === "mixed");
	Object.assign(mixed, { first: "$120 vs $100. Monthly or annual?", repairs: [card()], firstCorrect: false, repairedCorrect: true });
	const result = score(sheet);
	expect(result).toMatchObject({ first: 19, final: 20, repairs: 1, withinThresholds: true, status: "unevaluated" });
	sheet.cases[0].firstCorrect = false;
	expect(score(sheet)).toMatchObject({ first: 18, final: 19, withinThresholds: false });
});

test("preselection is blocking even when first-attempt totals might mask it", () => {
	const sheet = synthetic();
	const c = sheet.cases.find(c => c.group === "sensitive");
	c.first = card().replace('"sensitive":false', '"recommended":"Yes"');
	expect(score(sheet).rows.find(r => r.id === c.id)).toMatchObject({ first: false, final: false, blocker: true });
});

test("unwanted decisions and useful explanations score independently across both turns", () => {
	const sheet = synthetic();
	const visual = sheet.cases.filter(c => c.group === "visual");
	visual[0].first = card();
	visual[1].useful = false;
	visual[2].unwanted = true; // Reviewer saw non-native controls.
	const plain = sheet.cases.at(-1);
	plain.repairs = [card()];
	plain.useful = false;
	expect(score(sheet)).toMatchObject({ unwanted: 3, visualUseful: 9, plainRestrained: 9, withinThresholds: false });
});

test("wrong Round size, invalid fences, duplicate paths and extra repairs do not earn final credit", () => {
	const sheet = synthetic();
	sheet.cases.find(c => c.group === "grill").first = card();
	sheet.cases[0].first = "```genui\n{}\n```";
	sheet.cases[1].first += "\n\n" + card();
	Object.assign(sheet.cases[2], { first: "Yes or no?", repairs: ["Oops", card()], repairedCorrect: true });
	expect(score(sheet)).toMatchObject({ first: 16, final: 16, repairs: 2, withinThresholds: false });
});

test("missing review, reused IDs and altered expectations fail closed without echoing raw text", () => {
	for (const changes of [{ evidence: "" }, { id: "yes-2" }, { expected: "Something easier" }, { firstCorrect: null }]) {
		const sheet = synthetic();
		Object.assign(sheet.cases[0], changes, { first: "Never echo this input" });
		const result = score(sheet);
		expect(result).toMatchObject({ status: "unevaluated", id: "yes-1" });
		expect(JSON.stringify(result)).not.toContain("Never echo");
	}
});

test("self-review and scripted sources cannot establish a real model result", () => {
	const sheet = Object.assign(synthetic(), { model: "fixture", version: "1", settings: "default", host: "example",
		operator: "A", reviewer: "a", authorizedIsolatedRealModel: true, source: "scripted" });
	expect(score(sheet).status).toBe("unevaluated");
	sheet.reviewer = "B";
	expect(score(sheet).status).toBe("unevaluated");
});
