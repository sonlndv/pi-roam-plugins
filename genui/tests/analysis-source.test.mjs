import { test, expect } from "vitest";
import { parseCSV, refresh } from "../v2/analysis-source.ts";

test("an explicitly supplied CSV is a bounded snapshot, not a live connection", async () => {
	const data = parseCSV('\uFEFFCode,Units,Note\r\n007,0,"line one,\n""two"""\r\n1,,=CMD()\n', "today");
	expect(data.rows).toEqual([
		["007", 0, 'line one,\n"two"'],
		[1, null, "=CMD()"],
	]);
	expect(data.asOf).toBe("today");
	await expect(refresh({ current: data }, undefined, true)).rejects.toThrow(/snapshot/i);
	for (const bad of [
		"a,b\n1",
		'a\n"hello',
		'a\nhello"hi',
		'a\n"ok"oops',
		"a\n" + "b".repeat(2001),
		"a\n" + "1\n".repeat(5001),
	])
		expect(() => parseCSV(bad, "today")).toThrow();
});

import { compareSnapshots } from "../v2/analysis-source.ts";

test("review holds 120 while a permitted file has 137; monitoring follows only compatible updates", async () => {
	const current = parseCSV("Cost\n" + "1\n".repeat(120), "Monday");
	let csv = "Cost\n" + "1\n".repeat(137);
	const file = { queryPermission: async () => "granted", getFile: async () => new Blob([csv]) };
	const review = await refresh({ current }, file, true);
	expect(review.current.rows.length).toBe(120);
	expect(review.current.asOf).toBe("Monday");
	expect(review.pending.rows.length).toBe(137);
	expect(compareSnapshots(review.current, review.pending)).toEqual({ added: 17, removed: 0, schemaChanged: false });
	expect((await refresh(review, file, false)).current.rows.length).toBe(137);
	csv = "Price\n3\n";
	const changed = await refresh(review, file, false);
	expect(changed.current).toBe(current);
	expect(compareSnapshots(current, changed.pending).schemaChanged).toBe(true);
});

test("a withdrawn or unavailable file is never silently treated as fresh", async () => {
	const state = { current: parseCSV("Cost\n3", "Monday") };
	let reads = 0;
	const file = {
		queryPermission: async () => "denied",
		getFile: async () => {
			reads++;
			throw new Error("gone");
		},
	};
	await expect(refresh(state, file, false)).rejects.toThrow(/permission/i);
	expect(reads).toBe(0);
	await expect(refresh(state, { ...file, queryPermission: async () => "granted" }, true)).rejects.toThrow();
	expect(state.current.rows).toEqual([[3]]);
});

import { upload } from "../v2/analysis-source.ts";

test("an explicitly selected query export can refresh read-only; changing its source needs review", async () => {
	const snapshot = {
		kind: "analysis",
		title: "Revenue",
		sourceKind: "query",
		source: "Daily report",
		asOf: "Dec 1",
		columns: ["Cost"],
		rows: [[0]],
	};
	const file = (value) => new File([JSON.stringify(value)], "report.json", { type: "application/json" });
	const current = await upload(file(snapshot));
	expect(current).toEqual(snapshot);
	for (const bad of [{ query: "run this" }, { asOf: "" }, { sourceKind: "illustration" }, { rows: [["x", 2]] }]) {
		await expect(upload(file({ ...snapshot, ...bad }))).rejects.toThrow();
	}
	let update = { ...snapshot, asOf: "Dec 2", rows: [[4]] };
	const reader = { queryPermission: async () => "granted", getFile: async () => file(update) };
	expect((await refresh({ current }, reader, false)).current).toEqual(update);
	expect((await refresh({ current }, reader, true)).pending).toEqual(update);
	update = { ...update, source: "Different report" };
	expect((await refresh({ current }, reader, false)).current).toEqual(current);
	expect((await refresh({ current }, reader, false)).pending).toEqual(update);
});

test("permission lost during refresh drops the unreviewed file and never echoes a reader error", async () => {
	const review = { current: parseCSV("Cost\n3", "Monday") };
	let allowed = true;
	const file = {
		queryPermission: async () => allowed ? "granted" : "denied",
		getFile: async () => {
			allowed = false;
			return new Blob(["Cost\nprivate-record"]);
		},
	};
	await expect(refresh(review, file, true)).rejects.toThrow(/permission/i);
	allowed = true;
	for (const method of ["getFile", "queryPermission"]) {
		const broken = { ...file, [method]: async () => { throw new Error("private-record"); } };
		await expect(refresh(review, broken, true)).rejects.toThrow(/^((?!private-record).)*$/);
	}
	expect(review.current.rows).toEqual([[3]]);
});

test.each(["permission", "file", "recheck", "bytes", "final"])("disconnect during %s stops the read before its next step", async stop => {
	const owner = new AbortController();
	const stages = ["permission", "file", "recheck", "bytes", "final"];
	const seen = [];
	const step = value => {
		seen.push(stages[seen.length]);
		if (seen.at(-1) === stop) owner.abort();
		return value;
	};
	const reader = {
		queryPermission: async () => step("granted"),
		getFile: async () => step({
			size: 6,
			arrayBuffer: async () => step(new TextEncoder().encode("Cost\n4").buffer),
		}),
	};
	const current = parseCSV("Cost\n3", "Monday");
	await expect(refresh({ current }, reader, false, owner.signal)).rejects.toMatchObject({ name: "AbortError" });
	expect(seen).toEqual(stages.slice(0, stages.indexOf(stop) + 1));
});
