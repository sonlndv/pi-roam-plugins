import { expect, test } from "vitest";
import { parseSpec } from "../v2/spec.ts";
import { lessons } from "./connected-reply.mjs";

const row = { criterion: "Access", values: [null, "All day"], decisive: true };
const matrix = { kind: "matrix", id: "terms", title: "Access terms", columns: ["Day", "Week"], rows: [row] };
const parse = (changes) => parseSpec(JSON.stringify({ ...lessons, sections: [{ ...matrix, ...changes }] }));

test("inline evidence requires unambiguous criteria and alternatives, aligned values and a decisive row", () => {
	expect(parse({}).sections).toEqual([matrix]);
	for (const changes of [
		{ columns: ["Day", "Da\u200by"] },
		{ columns: ["Day", "Week", "Month"] },
		{ rows: [row, row] },
		{ rows: [{ ...row, criterion: "Access\nType" }] },
		{ rows: [{ ...row, decisive: false }] },
		{ rows: [{ ...row, values: ["Limited", "\u200b"] }] },
		{ rows: Array.from({ length: 25 }, (_, i) => ({ ...row, criterion: `Item ${i}` })) },
	]) expect(() => parse(changes)).toThrow();
});
