import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { person } from "@earendil-works/pi-roam/v1/testing";
import { PrivateState } from "../v2/storage.ts";
import { deliver, preview, readRound } from "../v2/round.ts";
import { lessons } from "./connected-reply.mjs";

// Exercise the same private contract from a separate Pi sign-in. Interrupt
// after real worker acceptance, before the receipt, not by matching UI text.
async function interruptDelivery({ t, addr, entries, revision }) {
	const answer = (await entries())
		.map((e) => e.model?.[0])
		.find((m) => m?.role === "assistant" && m.content.some((part) => part.text?.includes('"Lesson plans"')));
	const key = JSON.stringify(["answer", addr.session, addr.conversation, `a:${answer.timestamp}`]);
	const second = await t.server.client(t.as, context);
	const guest = await t.server.client(await person(t.server, { name: "Guest" }, context), context);
	const open = (client, use) => client.root(async (ctx) => {
		const ref = await ctx.get(PrivateState, { key });
		(await ref.current.watch(ctx)).start(async () => {});
		return use(ref, ctx);
	}, context);
	assert.equal(await open(guest, (ref) => ref.current.value.value), null);
	return open(second, async (ref, ctx) => {
		const snapshot = ref.current.value;
		const draft = readRound(snapshot.value);
		assert.equal(draft.fields["note:Q1"], "Kiểm tra giá");
		assert.equal(draft.fields["choice:Q1"], "Decide later");
		assert.equal(preview(lessons, draft).text, revision);
		const sender = withTicks(await ctx.get(AgentConversation, addr), "send");
		await assert.rejects(deliver(lessons, snapshot.value, async (before, value) => {
			assert.equal(before, snapshot.value);
			assert.ok(await ref.save({ revision: snapshot.revision, value }, ctx));
		}, async (request) => {
			assert.equal(request.whenBusy, "followUp");
			assert.deepEqual(request.parts, [revision]);
			await sender.submit(request, ctx);
			throw new Error("acknowledgement lost");
		}), /acknowledgement lost/);
		const pending = readRound(ref.current.value.value).pending;
		assert.equal(pending.text, revision);
		return async () => assert.deepEqual(await open(second, (ref) => readRound(ref.current.value.value).sent), pending);
	});
}

// Continue from the acknowledged connected answer. Neither opening a revision
// nor resolving its edit conflict should be a submission.
export async function deliveryIntegrity({ b, wait, scoped, typeNote, entries, t, addr }) {
	const card = `document.querySelector('dialog[aria-label="Lesson plans"]')`;
	const click = (label) => scoped("Lesson plans", label);
	const replies = async () => (await entries())
		.filter((e) => e.model?.[0]?.role === "user")
		.map((e) => e.model[0].content.at(-1)?.text)
		.filter((text) => text?.includes("Lesson plans"));
	const [original] = await replies();
	await click("Revise");
	await wait(`${card}?.innerText.includes('Send revised reply') && !${card}.hasAttribute('data-draft-unsynced')`);
	const prior = `${card}.querySelector('details[aria-label="Previous submission"]')`;
	assert.equal(await b.evaluate(`${prior}?.querySelector('pre')?.textContent`), original);
	const review = (await b.evaluate(`${card}.innerText.includes('Review reply')`)) ? "Review reply" : "Edit reply";
	await click(review);
	await typeNote("Reply to Pi", " Check again", 'dialog[aria-label="Lesson plans"] ');
	await click("Decide later");
	await wait(`${card}.innerText.includes('Regenerate reply') && !${card}.hasAttribute('data-draft-unsynced')`);
	const submit = `[...${card}.querySelectorAll('button')].find(el=>el.textContent.trim()==='Send revised reply')`;
	assert.ok(await b.evaluate(`${submit}.disabled`));
	await click("Regenerate reply");
	await wait(`!${submit}.disabled`);
	assert.deepEqual(await replies(), [original]);
	const revision = `Revision 1 · Lesson plans\n${original.replace('Q1: Pay per lesson', 'Q1: Decide later (unresolved)')}`;
	const verifyReceipt = await interruptDelivery({ t, addr, entries, revision });
	await wait(`${card}?.innerText.includes('Delivery unconfirmed')`);
	assert.deepEqual(await replies(), [original, revision]);
	await b.evaluate(`(() => {
		const retry = [...${card}.querySelectorAll('button')].find(el=>el.textContent.trim()==='Retry');
		retry.click(); retry.click();
	})()`);
	await wait(`${card}?.innerText.includes('Submitted to Pi')`);
	await verifyReceipt();
	assert.deepEqual(await replies(), [original, revision]);
	console.log("Verified private revision, reconciliation, deferral, lost acknowledgement and idempotent retry.");
}

// A pre-composition answer: three independently addressed cards. Simulate old
// clients through the public private-state boundary, not the browser's cache.
const earlier = {
	...lessons,
	title: "Older tuition",
	questions: [{ ...lessons.questions[0], recommended: "Pass", reason: "Caps the cost." }],
	charts: [{ id: "cost", title: "Cost", supports: ["Q1"], table: false, points: [{ label: "May", value: 1500 }] }],
};
export const earlierAnswer = fence => [
	"Received both sections.",
	fence({ kind: "plan", title: "Older plan", steps: [{ id: "A", title: "Review" }] }),
	fence({ kind: "decision", title: "Older choice", questions: lessons.questions }),
	fence(earlier),
].join("\n\n");

export async function earlierReplies({ b, client, addr, wait, replies, scoped }) {
	const before = await replies();
	const reserved = await client.root(async ctx => {
		const { items } = await withTicks(await ctx.get(AgentConversation, addr), "read").entries({ limit: 10, order: "descending" }, ctx);
		const answer = items.map(e => e.model?.[0]).find(m => m?.role === "assistant" && m.content.some(p => p.text?.includes('"Older tuition"')));
		const open = async (kind, ...block) => {
			const key = JSON.stringify([kind, addr.session, addr.conversation, `a:${answer.timestamp}`, ...block]);
			const ref = await ctx.get(PrivateState, { key });
			(await ref.current.watch(ctx)).start(async () => {});
			return ref;
		};
		const plan = await open("v2", 0);
		const draft = await open("v2", 1);
		const pending = await open("answer");
		async function seed(ref, value) {
			assert.equal(await ref.save({ value, revision: 0 }, ctx), 1);
		}
		await seed(plan, JSON.stringify({ fields: {}, revision: 0, sent: { id: "old", text: "Historic review" } }));
		await seed(draft, JSON.stringify({ fields: { "note:Q1": "Still private" }, revision: 0 }));
		await assert.rejects(deliver(earlier, null, (_, value) => seed(pending, value), async () => {
			throw new Error("unconfirmed");
		}), /unconfirmed/);
		return readRound(pending.current.value.value).pending.text;
	}, context);
	await b.reload();
	const panel = title => `document.querySelector('dialog[aria-label="${title}"]')`;
	await wait(`${panel("Older plan")}?.innerText.includes('Historic review')`);
	await wait(`${panel("Older choice")}?.querySelector('textarea[aria-label="Note for Q1"]')?.value === 'Still private'`);
	const pending = panel("Older tuition");
	await wait(`${pending}?.querySelector('canvas') && ${pending}.innerText.includes('Delivery unconfirmed')`);
	await b.evaluate(`${pending}.querySelector('canvas').dispatchEvent(new Event('contextlost'))`);
	await wait(`${pending}.innerText.includes('Evidence unavailable')`);
	assert.equal(await b.evaluate(`${pending}.querySelector('[aria-label="Reply preview"]').textContent`), reserved);
	assert.deepEqual(await replies(), before);
	await scoped("Older tuition", "Retry");
	// Reload may restore a reading position far above the virtualized transcript's tail.
	// Follow the reply after the older card has collapsed to its receipt.
	await wait(`${pending}?.innerText.includes('Submitted to Pi')`);
	await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", x: 180, y: 350, deltaX: 0, deltaY: 8000 });
	await wait(`document.body.innerText.includes('Retry received.')`);
	assert.deepEqual(await replies(), [...before, "Older tuition\nQ1: Pass"]);
	console.log("Verified isolated older receipt, private draft and explicit retry after sole chart loss.");
}
