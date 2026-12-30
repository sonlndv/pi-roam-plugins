import assert from "node:assert/strict";
import test from "node:test";
import { beginTurn, finishTurn, through } from "../history.ts";

const a = { id: "a", question: "same", quote: "tree" },
	b = { id: "b", question: "same" },
	c = { id: "c", question: "private" };
test("first send, stopped send, stale writer and a late answer", () => {
	const one = beginTurn([], 0, a);
	assert.deepEqual(one, [a]);
	assert.equal(beginTurn(one, 0, b), null);
	assert.equal(beginTurn(one, 1, a), null);
	const two = beginTurn(one, 1, b);
	assert.equal(finishTurn(two, "a", "late"), null);
	assert.equal(through(two, "a"), null);
	const done = finishTurn(two, "b", "fine");
	assert.equal(finishTurn(done, "b", "redo"), null);
	assert.equal(beginTurn(done, 1, c), null);
	const three = finishTurn(beginTurn(done, 2, c), "c", "private");
	assert.deepEqual(through(three, "b"), [{ ...b, answer: "fine" }]);
	assert.equal(through(three, "x"), null);
	assert.deepEqual(one, [a]);
});

test("pages join across an emoji and never expose a later answer", async () => {
	const { referencePage } = await import("../history.ts");
	const turn = { ...b, answer: `${"🌲".repeat(12000)}last` };
	const turns = [a, turn, { ...c, answer: "hidden" }];
	let next = 0,
		text = "";
	do {
		const page = referencePage(turns, "b", next);
		assert(page.reference.isWellFormed());
		assert(page.reference.length <= 12000);
		text += page.reference;
		next = page.next;
	} while (next !== null);
	assert.deepEqual(JSON.parse(text), [{ question: "same", answer: turn.answer }]);
	assert.equal(referencePage(turns, "missing", 0), null);
	assert.equal(referencePage([], turn.id, 0), null);
});
