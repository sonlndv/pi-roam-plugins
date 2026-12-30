import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { LiveEdit, LiveState } from "../../live-state.ts";
import { LiveStore } from "../../live-state-store.ts";

const { dataDir, plugin, session, input, retired } = JSON.parse(process.argv[2]);
const server = await testServer({ dataDir, plugins: [plugin] }, context);
try {
	const page = await server.client(await owner(server, context), context);
	const view = await page.get(LiveState, { session, id: input.id }, context);
	const before = await view.snapshot(context);
	const retried = await server.host.root(async ctx => (await ctx.get(LiveEdit, { session })).create(input, ctx), context,
		{ principal: { kind: "worker", session } });
	assert.deepEqual(retried, { id: input.id, revision: before.revision });
	assert.deepEqual(await view.snapshot(context), before);
	assert.equal(retired.length, 2, "both permanent deletion fixtures removed before restart");
	await server.host.root(async ctx => {
		const store = await ctx.get(LiveStore, {});
		for (const address of retired) assert.deepEqual((await store.collections.one.page(address, 1, ctx)).items, []);
	}, context);
	console.log(JSON.stringify(before));
} finally {
	await server.stop(context);
	assert.deepEqual(server.errors, []);
}
