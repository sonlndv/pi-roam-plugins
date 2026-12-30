import { AsyncLocalStorage } from "node:async_hooks";
import { mock } from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cp, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { BACKGROUND_CONTEXT as context, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, makeWorkspace, OneThing, ServerRuntime, SessionAccess, Things } from "@earendil-works/pi-roam/v1/server";
import { fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai/providers/faux";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { builtInPlugin, owner, person, testHarness, testServer, TEST_MODEL_PROVIDER } from "@earendil-works/pi-roam/v1/testing";

let server, pi, origin, sibling, survivor, alpha, alphaPerson, beta, outsider, asOwner, hostOwner, agent, otherAgent, contracts, plugin, replayLog;
let expectedCancellations = 0;
const commitScope = new AsyncLocalStorage();
const commitScopeKey = Symbol.for("son.genui.test.live-commit");
const retired = [];
const root = (who, fn) => server.host.root(fn, context, { principal: who });
const createInput = (title = "Groceries", labels = ["Milk", "<script>plain text</script>"]) => ({
	id: uuidv7(), initial: { version: 1, title, items: labels.map(label => ({ id: uuidv7(), label })) },
});
const get = (client, id, session = origin) => client.get(contracts.LiveState, { session, id }, context);
const editAs = (who, method, input, session = origin) => root(who, async ctx =>
	(await ctx.get(contracts.LiveEdit, { session }))[method](input, ctx));
const create = (input, who = agent, session = origin) => editAs(who, "create", input, session);

beforeAll(async () => {
	const hasProduct = !!await stat("live-state.ts").catch(error => { if (error.code !== "ENOENT") throw error; });
	if (hasProduct) {
		contracts = await import("../live-state.ts");
		plugin = await mkdtemp(join(tmpdir(), "lv-"));
		await cp(process.cwd(), plugin, { recursive: true, filter: path => !relative(process.cwd(), path) ||
			/^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
		const manifest = join(plugin, "plugin.json");
		await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
		replayLog = join(plugin, "attempts.jsonl");
		const tools = join(plugin, "live-state-worker.ts");
		if ((await stat(tools).catch(error => { if (error.code !== "ENOENT") throw error; }))) {
			let code = await readFile(tools, "utf8");
			const instrument = (anchor, statement) => {
				expect(code.split(anchor)).toHaveLength(2);
				code = code.replace(anchor, `${statement}\n${anchor}`);
			};
			instrument("return result({ id, reference:", `if (args.title === "Replay create") await pauseReceipt("create", id, id, api, context);`);
			instrument("return result(changed);", `if (change.kind === "add" && change.label === "Replay add") await pauseReceipt("add", args.id, change.item, api, context);`);
			await writeFile(tools, code + `\nimport {appendFileSync, existsSync, writeFileSync} from "node:fs";
async function pauseReceipt(kind, id, item, api, context) {
  const marker = ${JSON.stringify(replayLog)} + "." + kind;
  const first = !existsSync(marker);
  if (first) writeFileSync(marker, "parked");
  appendFileSync(${JSON.stringify(replayLog)}, JSON.stringify({kind, id, item, task: api.taskId, call: api.callId, first}) + "\\n");
  if (!first) return;
  const signal = context.abortSignal;
  if (!signal) throw new Error("No invocation cancellation");
  if (!signal.aborted) await new Promise(resolve => signal.addEventListener("abort", resolve, {once:true}));
  signal.throwIfAborted();
}\n`);
		}
		await instrumentCommitGate(join(plugin, "live-state-store.ts"));
	}
	server = await testServer({ plugins: plugin ? [plugin, TEST_MODEL_PROVIDER] : [] }, context);
	hostOwner = await owner(server, context);
	const folder = `${server.home}/fixture`;
	await mkdir(folder);
	[pi, origin, sibling, survivor] = await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		const parent = await things.pi({}, ctx);
		const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const make = async name => (await makeWorkspace(things, SessionWorkspace, {
			workspace: parent, name, by: { kind: "person", person: hostOwner.person },
			input: { location: { kind: "folder", location: { machine, folder } } },
		}, ctx)).workspace;
		return [parent, await make("List origin"), await make("Other session"), await make("Surviving session")];
	}, context);
	agent = { kind: "worker", session: origin };
	otherAgent = { kind: "worker", session: sibling };
	alphaPerson = await person(server, { name: "List editor", in: [origin, sibling], role: "participant" }, context);
	alpha = await server.client(alphaPerson, context);
	beta = await server.client(await person(server, { name: "List viewer", in: [origin], role: "viewer" }, context), context);
	outsider = await server.client(await person(server, { name: "Not shared", in: [sibling], role: "viewer" }, context), context);
	asOwner = await server.client(hostOwner, context);
}, 60_000);

afterAll(async () => {
	await server?.close(context);
	if (plugin) await rm(plugin, { recursive: true, force: true });
	// Chord reports one cancellation for each deliberately sealed staged transaction, and no other errors.
	expect((server?.errors ?? []).map(event => ({ kind: event.kind, host: event.error.kind, object: event.error.object,
		code: event.error.error?.code, reason: event.error.error?.reason }))).toEqual(Array.from({ length: expectedCancellations }, () => ({
		kind: "host", host: "transaction_cancelled", object: "son.genui.live-store", code: "forbidden", reason: "revoked",
	})));
}, 30_000);

test("one collection is visible to two signed-in clients and the session worker, without crossing session scope", async () => {
	// Prove the host fixture works on the product-less base before asserting the missing feature.
	expect(await root(agent, async ctx => (await ctx.get(SessionAccess, {
		session: origin, callerKey: callerKey(agent),
	})).answer.value?.ticks)).toContain("configure");
	expect(contracts, "The approved GenUI Live contract is absent").toBeDefined();
	const input = createInput();
	await expect(create(input)).resolves.toEqual({ id: input.id, revision: 1 });
	const [left, right] = await Promise.all([get(alpha, input.id), get(beta, input.id)]);
	const snapshot = await left.snapshot(context);
	expect(snapshot).toMatchObject({ version: 1, title: input.initial.title, revision: 1,
		items: input.initial.items.map(item => ({ ...item, done: false, revision: 1 })) });
	expect(await right.snapshot(context)).toEqual(snapshot);
	expect(await root(agent, async ctx => (await ctx.get(contracts.LiveState, {
		session: origin, id: input.id,
	})).snapshot(ctx))).toEqual(snapshot);
	await expect((await get(alpha, input.id, sibling)).snapshot(context)).rejects.toThrow(/unavailable/i);
	await expect((await get(beta, uuidv7())).snapshot(context)).rejects.toThrow(/unavailable/i);
	await expect(get(outsider, input.id)).rejects.toThrow(/unavailable/i);
	await expect(create(createInput(), agent, sibling)).rejects.toThrow(/unavailable/i);
	// A grant at the target does not turn a foreign worker into the target session's worker.
	const foreign = { kind: "agent", session: sibling };
	await setRole(foreign, "editor");
	try {
		await expect(create(createInput(), otherAgent, origin)).rejects.toThrow(/unavailable/i);
		await expect(root(otherAgent, ctx => ctx.get(contracts.LiveState, { session: origin, id: input.id }))).rejects.toThrow(/unavailable/i);
	} finally {
		await asOwner.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: origin }), "share")
			.unsetRole({ party: foreign }, ctx), context);
	}
	await expect(beta.get(contracts.LiveEdit, { session: origin }, context)).rejects.toThrow(/unavailable/i);
	left.release(); right.release();
});

test("only bounded versioned collections with unique item identities are created", async () => {
	expect(contracts, "The approved GenUI Live contract is absent").toBeDefined();
	for (const bad of [
		{ ...createInput(), workspace: sibling }, createInput("x".repeat(257)), createInput("Valid", ["x".repeat(257)]),
		createInput("Valid", Array(101).fill("Same label")), (() => {
			const input = createInput(); input.initial.items[1].id = input.initial.items[0].id; return input;
		})(), { ...createInput(), initial: { version: 2, title: "Future", items: [] } },
	]) await expect(create(bad)).rejects.toThrow();
	for (const max of [99, 100]) {
		const input = createInput("x".repeat(256), Array(max).fill("Same label"));
		await create(input);
		expect((await (await get(alpha, input.id)).snapshot(context)).items).toHaveLength(max);
	}
	await expect(asOwner.root(async ctx => (await ctx.get(contracts.LiveEdit, { session: origin })).create(createInput(), ctx), context))
		.rejects.toThrow(/unavailable/i);
});

const edit = (client, id, change) => client.root(async ctx =>
	(await ctx.get(contracts.LiveEdit, { session: origin })).change({ id, change }, ctx), context);
const setDone = (item, expected, done) => ({ kind: "setDone", item, expected, done });
const add = (label, item = uuidv7()) => ({ kind: "add", item, label });

test("independent changes converge, but a stale item revision never overwrites", async () => {
	const input = createInput();
	await create(input);
	const [milk, bread] = input.initial.items.map(x => x.id);
	const left = await get(alpha, input.id), right = await get(beta, input.id);
	const mutations = await Promise.all([
		edit(alpha, input.id, setDone(milk, 1, true)),
		editAs(agent, "change", { id: input.id, change: setDone(bread, 1, true) }),
	]);
	expect(mutations.map(r => r.revision).sort()).toEqual([2, 3]);
	for (const view of [left, right]) {
		const snapshot = await until(view.current, now => now?.revision === 3, context);
		expect(snapshot.items.map(x => x.done)).toEqual([true, true]);
	}
	await expect(edit(beta, input.id, setDone(milk, 2, false))).rejects.toThrow(/unavailable/i);
	expect(await edit(alpha, input.id, setDone(milk, 2, true))).toEqual({ status: "unchanged", revision: 3 });
	const sameItem = await Promise.all([
		edit(alpha, input.id, setDone(milk, 2, false)),
		editAs(agent, "change", { id: input.id, change: setDone(milk, 2, false) }),
	]);
	expect(sameItem.map(r => r.status).sort()).toEqual(["applied", "conflict"]);
	expect(await edit(alpha, input.id, setDone(milk, 1, true))).toEqual({ status: "conflict", revision: 4 });
	expect(await right.snapshot(context)).toMatchObject({ revision: 4, items: [{ id: milk, revision: 3, done: false }, { id: bread, revision: 2, done: true }] });
	left.release(); right.release();
});

test("create and add replays remain idempotent after intervening writes and at capacity", async () => {
	const input = createInput("Bounded", Array(99).fill("A"));
	await create(input);
	const [last, spare] = [add("One"), add("Two")];
	const racing = await Promise.allSettled([edit(alpha, input.id, last), edit(alpha, input.id, spare)]);
	expect(racing.map(r => r.status).sort()).toEqual(["fulfilled", "rejected"]);
	const winner = racing[0].status === "fulfilled" ? last : spare;
	await edit(alpha, input.id, setDone(winner.item, 1, true));
	expect(await create(input)).toEqual({ id: input.id, revision: 3 });
	expect(await edit(alpha, input.id, winner)).toEqual({ status: "unchanged", revision: 3 });
	await expect(edit(alpha, input.id, { ...winner, label: "Changed" })).rejects.toThrow(/already used/i);
	await expect(create({ ...input, initial: { ...input.initial, title: "Changed" } })).rejects.toThrow(/already used/i);
	const snapshot = await (await get(alpha, input.id)).snapshot(context);
	expect(snapshot.items).toHaveLength(100);
	expect(snapshot.items.at(-1)).toMatchObject({ id: winner.item, revision: 2, done: true });
	expect(snapshot.revision).toBe(3);
});

test("the typed Live tools never accept a session or expose item text in a reference", async () => {
	const { extension } = await import("./authored.mjs");
	const { withChordHost } = await import("@earendil-works/pi-roam/v1/worker");
	const tools = extension(undefined, origin).tools;
	const tool = name => {
		const found = tools.find(item => item.name === `son__genui__live_${name}`);
		expect(found, `typed Live ${name} tool`).toBeDefined();
		return found;
	};
	const workerHost = { root: fn => root(agent, fn) };
	const workerContext = withChordHost(workerHost, context);
	const testCall = () => {
		const values = new Map();
		return { memo: async (key, value) => {
			if (!values.has(key)) values.set(key, value);
			return values.get(key);
		} };
	};
	const args = { title: "Trip", labels: ["Bring <marker>"] };
	await expect(tool("create").execute({ ...args, session: sibling }, testCall(), workerContext)).rejects.toThrow();
	const call = testCall();
	const first = await tool("create").execute(args, call, workerContext);
	const { id, reference } = first.structuredOutput;
	expect(reference).toBe(`\`\`\`genui-live\n{"v":1,"id":"${id}"}\n\`\`\``);
	const change = tool("change"), changeArgs = { id, change: { kind: "add", label: "Water" } };
	const sameCall = testCall();
	expect((await change.execute(changeArgs, sameCall, workerContext)).structuredOutput).toEqual({ status: "applied", revision: 2 });
	expect((await change.execute(changeArgs, sameCall, workerContext)).structuredOutput).toEqual({ status: "unchanged", revision: 2 });
	expect((await tool("create").execute(args, call, workerContext)).structuredOutput.id).toBe(id);
	const state = await tool("state").execute({ id }, testCall(), workerContext);
	expect(state.structuredOutput.items.map(item => item.label)).toEqual(["Bring <marker>", "Water"]);
	expect((await change.execute(changeArgs, testCall(), workerContext)).structuredOutput).toEqual({ status: "applied", revision: 3 });
});

test("Durable rejects malformed tool input before coercion without echoing data", async () => {
	const h = await testHarness(server, { plugins: [plugin, builtInPlugin("environments")] }, context);
	try {
		const id = uuidv7();
		const signals = [
			["create", { title: "Synthetic secret marker", labels: [123] }, "Expected a Live title"],
			["state", { id: "Synthetic secret marker" }, "Expected one Live collection ID"],
			["change", { id, change: { kind: "setDone", item: uuidv7(), expected: "1", done: "true" } }, "Expected a typed Live item change"],
		];
		for (const [name, args, message] of signals) {
			h.respond([fauxAssistantMessage([fauxToolCall("codemode", { code: `return await tools.son__genui__live_${name}(${JSON.stringify(args)});` })], { stopReason: "toolUse" }),
				fauxAssistantMessage("Rejected malformed input.")]);
			expect((await h.ask(`Invalid test ${name}.`, context)).status).toBe("done");
			const result = h.results().at(-1);
			expect(result.text).toContain(message);
			expect(result.text).not.toContain("Synthetic secret marker");
		}
		expect(h.errors).toEqual([]);
	} finally { await h.close(context); }
}, 30_000);

test("Durable resumes the same create and add executions interrupted after commit, before receipt", async () => {
	const harness = await testHarness(server, { plugins: [plugin, builtInPlugin("environments")] }, context);
	const attempts = () => readFile(replayLog, "utf8").then(text => text.trim().split("\n").map(line => JSON.parse(line)),
		error => { if (error.code === "ENOENT") return []; throw error; });
	const script = (name, args) => [
		fauxAssistantMessage([fauxToolCall("codemode", { code: `return await tools.son__genui__live_${name}(${JSON.stringify(args)});` })], { stopReason: "toolUse" }),
		fauxAssistantMessage("Receipt observed."),
	];
	const find = async (name, count) => {
		await expect.poll(async () => (await attempts()).filter(a => a.kind === name).length).toBe(count);
		return (await attempts()).filter(a => a.kind === name);
	};
	const read = async id => (await get(asOwner, id, harness.session)).snapshot(context);
	const change = (id, value) => asOwner.root(async ctx =>
		(await ctx.get(contracts.LiveEdit, { session: harness.session })).change({ id, change: value }, ctx), context);
	const command = name => name === "create" ? { title: "Replay create", labels: ["Before"] } : { id, change: { kind: "add", label: "Replay add" } };
	let id;
	try {
		for (const name of ["create", "add"]) {
			const priorResults = harness.results().length;
			harness.respond(script(name === "create" ? name : "change", command(name)));
			let early;
			const ask = harness.ask(`Run ${name}.`, context).then(value => (early = { value }), error => (early = { error }));
			const [first] = await find(name, 1).catch(error => {
				throw new Error(`No ${name} receipt gate: ${JSON.stringify({ early, results: harness.results(), errors: harness.errors })}`, { cause: error });
			});
			id = first.id;
			const before = await read(id);
			expect(before.items).toHaveLength(name === "create" ? 1 : 2);
			await change(id, setDone(before.items.at(-1).id, 1, true));
			const edited = await read(id);
			expect(harness.results()).toHaveLength(priorResults);
			await harness.restart(context);
			const [, replayed] = await find(name, 2);
			expect(replayed).toEqual({ ...first, first: false });
			await expect.poll(() => harness.results().length).toBe(priorResults + 1);
			expect(harness.results().at(-1).isError).toBe(false);
			expect(await read(id)).toEqual(edited);
			const interrupted = await ask;
			expect(interrupted.error).toBeDefined();
		}
		expect(harness.errors).toEqual([]);
	} finally { await harness.close(context); }
}, 30_000);

// Only the copied fixture gets these barriers. The first is inside the transaction callback,
// after staging the change and after the production authority check, before the store step.
async function instrumentCommitGate(file) {
	let code = await readFile(file, "utf8");
	globalThis[commitScopeKey] = commitScope;
	const anchor = `change: ({ session, value }, ctx) => self.tx(async tx => {
				tx.check(() => { if (ctx.abortSignal?.aborted) throw unavailable(); });
				return changeLive(tx, rows, session, value);
			}, ctx),`;
	expect(code.split(anchor)).toHaveLength(2);
	const createAnchor = "return createLive(tx, rows, session, value);";
	expect(code.split(createAnchor)).toHaveLength(2);
	code = code.replace(createAnchor, `const answer = await createLive(tx, rows, session, value);
		await commitGate({ kind: "add", label: value.initial.title, item: value.id }, "pre");
		return answer;`);
	code = code.replace(anchor, `change: async ({ session, value }, ctx) => {
				const changed = await globalThis[Symbol.for("son.genui.test.live-commit")].run(value.change.item, () => self.tx(async tx => {
					tx.check(() => { if (ctx.abortSignal?.aborted) throw unavailable(); });
					const answer = await changeLive(tx, rows, session, value);
					await commitGate(value.change, "pre");
					return answer;
				}, ctx));
				await commitGate(value.change, "post");
				return changed;
			},`);
	await writeFile(file, code + `\nimport { existsSync, writeFileSync } from "node:fs";
async function commitGate(change, phase) {
  if (change.kind !== "add" || !change.label.startsWith("Gate " + phase + " ")) return;
  const gate = ${JSON.stringify(plugin)} + "/" + change.item;
  writeFileSync(gate + ".arrived", phase);
  while (!existsSync(gate + ".release")) await new Promise(resolve => setTimeout(resolve, 10));
  writeFileSync(gate + ".left", phase);
}\n`);
}
const waitMarker = (change, marker) => expect.poll(async () => {
	return (await stat(join(plugin, `${change.item}.${marker}`)).catch(error => { if (error.code !== "ENOENT") throw error; })) !== undefined;
}).toBe(true);
const reached = change => waitMarker(change, "arrived");
const release = change => writeFile(join(plugin, `${change.item}.release`), "continue");
const setRole = (party, role, thing) => asOwner.root(async ctx =>
	withTicks(await ctx.get(Workspace, { workspace: origin }), "share").setRole({ party, role, ...(thing ? { thing } : {}) }, ctx), context);
const accessFor = (who, accepts = () => true) => server.host.root(async ctx => {
	const { answer } = await ctx.get(SessionAccess, { session: origin, callerKey: callerKey(who) });
	return until(answer, accepts, ctx);
}, context);

for (const [label, who, role, lost, baseline] of [
	["human Send", "person", "viewer", "send", "participant"],
	["human Read", "person", "none", "read", "participant"],
	["worker Configure", "worker", "viewer", "configure", "editor"],
	["worker Read", "worker", "none", "read", "editor"],
]) test(`a pre-commit staged write cannot cross the ${label} revocation cut`, async () => {
	const input = createInput();
	await create(input);
	const writer = who === "person" ? alphaPerson : agent;
	const party = who === "person" ? { kind: "person", person: alphaPerson.person } : { kind: "agent", session: origin };
	const thing = who === "worker" ? (await accessFor(agent)).agentThing : undefined;
	const change = add(`Gate pre ${label}`);
	const invoke = who === "person" ? edit(alpha, input.id, change) : editAs(agent, "change", { id: input.id, change });
	const outcome = invoke.then(() => "committed", error => error.code ?? error.name);
	try {
		await reached(change);
		await setRole(party, role, thing);
		await accessFor(writer, now => !now?.ticks.includes(lost));
		const later = add("After revoke");
		await expect(who === "person" ? edit(alpha, input.id, later) : editAs(agent, "change", { id: input.id, change: later }))
			.rejects.toThrow(/unavailable/i);
		expectedCancellations++;
		await release(change);
		await waitMarker(change, "left");
		expect(await outcome).toMatch(/forbidden|released|unavailable/);
		await expect.poll(() => server.errors.length).toBe(expectedCancellations);
		const snapshot = await (await get(beta, input.id)).snapshot(context);
		expect(snapshot.revision).toBe(1);
		expect(snapshot.items).toHaveLength(2);
	} finally { await release(change); await setRole(party, baseline, thing); }
});

test("reverse ordering keeps an admitted commit once even when its reply is late", async () => {
	const input = createInput(); await create(input);
	const change = add("Gate post admitted");
	const order = [];
	const outcome = edit(alpha, input.id, change).then(value => ({ value }), error => ({ error })).finally(() => order.push("reply"));
	const party = { kind: "person", person: alphaPerson.person };
	try {
		await reached(change);
		const observer = await get(beta, input.id);
		expect((await observer.snapshot(context)).revision).toBe(2);
		await setRole(party, "viewer");
		await accessFor(alphaPerson, now => !now?.ticks.includes("send"));
		order.push("revoke");
		await release(change);
		const settled = await outcome;
		if (settled.value) expect(settled.value).toEqual({ status: "applied", revision: 2 });
		if (settled.error) expect(settled.error.code).toMatch(/forbidden|released|unavailable/);
		expect(order).toEqual(["revoke", "reply"]);
		expect((await observer.snapshot(context)).items.filter(item => item.id === change.item)).toHaveLength(1);
		observer.release();
	} finally { await release(change); await setRole(party, "participant"); }
});

// Observe Chord at its actual store.commit boundary, after Transaction.commit's ordinary
// cancellation check and after #step has created its queued cancellation promise.
for (const withGuard of [true, false]) test(`queued commit fence after ordinary abort check (step guard ${withGuard ? "on" : "control off"})`, async () => {
	const { store } = (await server.host.registry(ServerRuntime, context)).value;
	const original = store.commit;
	const input = createInput(); await create(input);
	const change = add("Queued store admission");
	const arrive = Promise.withResolvers(), depart = Promise.withResolvers(), done = Promise.withResolvers();
	const events = [];
	const intercept = mock.method(store, "commit", function (writes, fence, ctx) {
		if (commitScope.getStore() !== change.item) return original.call(this, writes, fence, ctx);
		const queued = { abortable: ctx.abortSignal !== undefined, orders: writes.map(step => step.order) };
		const passed = writes.flatMap(step => step.order === "check" ? withGuard ? [{ ...step, apply: (...args) => {
			events.push("check"); return step.apply(...args);
		} }] : [] : [step]);
		arrive.resolve(queued);
		const commit = depart.promise.then(() => original.call(this, passed, { ...fence, admit() {
			const admitted = fence.admit(); events.push(admitted ? "admitted" : "sealed"); return admitted;
		} }, ctx));
		void commit.then(() => done.resolve("stored"), error => done.resolve(error));
		return commit;
	});
	const party = { kind: "person", person: alphaPerson.person };
	const outcome = edit(alpha, input.id, change).then(() => "committed", error => error.code ?? error.name);
	try {
		const queued = await arrive.promise;
		expect(queued.abortable).toBe(false);
		expect(queued.orders).toContain("check");
		expect(queued.orders).toContain("write");
		await setRole(party, "viewer");
		await accessFor(alphaPerson, value => !value?.ticks.includes("send"));
		depart.resolve();
		const stored = await done.promise;
		expect(await outcome).toMatch(/forbidden|released|unavailable/);
		const snapshot = await (await get(beta, input.id)).snapshot(context);
		if (withGuard) {
			expectedCancellations++;
			expect(events).toEqual(["admitted", "check"]);
			expect(stored.code).toBe("forbidden");
			expect(snapshot.revision).toBe(1);
			expect(snapshot.items.some(item => item.id === change.item)).toBe(false);
		} else {
			// This control changes one isolated row only. Removing the step guard does not ship.
			expect(events).toEqual(["admitted"]);
			expect(stored).toBe("stored");
			expect(snapshot.revision).toBe(2);
			expect(snapshot.items.some(item => item.id === change.item)).toBe(true);
		}
	} finally {
		depart.resolve(); intercept.mock.restore(); await setRole(party, "participant");
	}
});

test("a downgraded worker keeps inspection with Read, loses held and fresh reads with None", async () => {
	const input = createInput(); await create(input);
	const sessionThing = (await accessFor(agent)).agentThing;
	const party = { kind: "agent", session: origin };
	const workerClient = await server.client(agent, context);
	const held = await get(workerClient, input.id);
	const following = await held.current.watch(context);
	const seen = [];
	following.start(async event => { if (event.kind === "value") seen.push(event.value.revision); });
	try {
		await setRole(party, "viewer", sessionThing);
		await accessFor(agent, now => now?.ticks.includes("read") && !now.ticks.includes("configure"));
		expect((await held.snapshot(context)).items).toHaveLength(2);
		expect((await (await get(workerClient, input.id)).snapshot(context)).revision).toBe(1);
		await expect(create(createInput())).rejects.toThrow(/unavailable/i);
		await setRole(party, "none", sessionThing);
		await until(held.state, state => state.kind === "failed", context);
		await expect(held.snapshot(context)).rejects.toThrow();
		await expect(get(workerClient, input.id)).rejects.toThrow(/unavailable/i);
		// A local watch of a failed reference may still have its last authorized value. It must never deliver new state.
		const denied = await held.current.watch(context);
		try {
			await edit(alpha, input.id, add("Only authorized readers see this"));
			expect((await (await get(beta, input.id)).snapshot(context)).revision).toBe(2);
			expect(seen.every(rev => rev <= 1)).toBe(true);
			expect(denied.value?.revision).toBeLessThan(2);
		} finally { await denied.stop(); }
	} finally { await following.stop(); held.release(); await setRole(party, "editor", sessionThing); }
});

test("archive removes held and fresh authority, unarchive restores data, and permanent deletion cleans rows", async () => {
	const input = createInput(); await create(input);
	const hold = await get(alpha, input.id);
	const parent = (method, args) => asOwner.root(async ctx =>
		withTicks(await ctx.get(Workspace, { workspace: pi }), "move")[method](args, ctx), context);
	await parent("archiveWorkspace", { workspace: origin, archived: true });
	await until(hold.state, state => state.kind === "failed", context);
	await expect(hold.snapshot(context)).rejects.toThrow();
	await expect(get(alpha, input.id)).rejects.toThrow(/unavailable/i);
	await expect(edit(alpha, input.id, add("Archived"))).rejects.toThrow(/unavailable/i);
	await parent("archiveWorkspace", { workspace: origin, archived: false });
	expect((await (await get(alpha, input.id)).snapshot(context)).revision).toBe(1);
	const store = await import("../live-state-store.ts");
	const removed = async (session, id, gate, run) => {
		const pending = run.then(() => "committed", error => error.code ?? error.name);
		try {
			await reached(gate);
			await parent("removeWorkspace", { workspace: session });
			expectedCancellations++;
			await release(gate);
			await waitMarker(gate, "left");
			expect(await pending).toMatch(/forbidden|released|unavailable/);
			await expect.poll(() => server.errors.length).toBe(expectedCancellations);
			await expect(get(asOwner, id, session)).rejects.toThrow(/unavailable/i);
			const rows = await server.host.root(async ctx =>
				(await ctx.get(store.LiveStore, {})).collections.one.page({ session, id }, 1, ctx), context);
			expect(rows.items).toEqual([]);
			retired.push({ session, id });
		} finally { await release(gate); }
	};
	const change = add("Gate pre delete");
	await removed(origin, input.id, change, edit(alpha, input.id, change));
	const late = createInput("Gate pre create");
	await removed(sibling, late.id, { item: late.id }, create(late, otherAgent, sibling));
});

test("a fresh Pi process reads the same collection and recognizes the original create identity", async () => {
	const input = createInput("Restart fixture");
	const actor = { kind: "worker", session: survivor };
	await create(input, actor, survivor);
	await editAs(actor, "change", { id: input.id, change: add("After initial") }, survivor);
	const before = await (await get(asOwner, input.id, survivor)).snapshot(context);
	const dataDir = server.dataDir;
	await server.stop(context);
	const { stdout } = await promisify(execFile)(process.execPath, ["tests/fixtures/live-state-restart.mjs", JSON.stringify({
		dataDir, plugin, session: survivor, input, retired,
	})], { timeout: 20_000 });
	expect(JSON.parse(stdout.trim())).toEqual(before);
}, 30_000);

test("Live has a reusable fail-closed binding rather than fixture-specific recovery", async () => {
	const present = await stat("live-state-binding.ts").then(() => true, error => { if (error.code === "ENOENT") return false; throw error; });
	expect(present, "Production binding is required for the Live visual fixture").toBe(true);
	const { bindLiveState } = await import("../live-state-binding.ts");
	expect(bindLiveState).toBeTypeOf("function");
});
