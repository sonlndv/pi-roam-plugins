import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { AllPeople, BACKGROUND_CONTEXT as context, until, uuidv7 } from "@earendil-works/pi-roam/v1";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { InlineDisplay } from "../media-display.ts";
import { PermissionStore } from "../media-permission-store.ts";

let plugin, server, as, guest;
const ask = { revision: 0, mode: "ask", until: null };
const allow = { expectedRevision: 0, mode: "allowed", end: "takeBack" };

async function signedIn(reader) {
	return server.host.root(async ctx => {
		const signIns = await ctx.get(SignIns, {});
		const { token } = await signIns.issue({ person: reader.person, name: reader.name, provider: "test",
			subject: reader.person, label: "Disposable display setting", kind: "browser" }, ctx);
		return signIns.verify(token, ctx);
	}, context);
}

function act(principal, run) {
	return server.host.root(async ctx => run(await ctx.get(InlineDisplay, {}), ctx), context, { principal });
}

beforeAll(async () => {
	plugin = await mkdtemp(join(tmpdir(), "genui-display-test-"));
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	server = await testServer({ plugins: [plugin] }, context);
	as = await owner(server, context);
	guest = await person(server, { name: "Another reader" }, context);
}, 60_000);

afterAll(async () => {
	await server?.close(context);
	if (plugin) await rm(plugin, { recursive: true, force: true });
	expect(server?.errors.length ?? 0).toBe(0);
}, 30_000);

test("display choice follows a reader across sign-ins without changing another person's setting", async () => {
	const first = await signedIn(as), second = await signedIn(as), other = await signedIn(guest);
	await act(second, async (display, ctx) => {
		expect(await until(display.current, Boolean, ctx)).toEqual(ask);
		expect(await act(first, (api, ctx) => api.choose(allow, ctx))).toEqual({ revision: 1, mode: "allowed", until: null });
		expect(await until(display.current, p => p?.revision === 1, ctx)).toMatchObject({ mode: "allowed" });
		expect(await act(other, (api, ctx) => until(api.current, Boolean, ctx))).toEqual(ask);
		expect(await display.choose({ expectedRevision: 1, mode: "blocked" }, ctx)).toEqual({ revision: 2, mode: "blocked", until: null });
	});
	for (const principal of [as, { kind: "server" }, { kind: "worker", session: uuidv7() }]) {
		await expect(act(principal, (api, ctx) => api.choose(allow, ctx))).rejects.toThrow();
	}
	for (const args of [{ ...allow, person: as.person }, { ...allow, until: 1 }, { ...allow, end: "forever" }]) {
		await expect(act(other, (api, ctx) => api.choose(args, ctx))).rejects.toThrow();
	}
});

test("simultaneous choices have one winner and expiry advances the authoritative revision", async () => {
	const reader = await signedIn(guest), second = await signedIn(guest);
	const change = (who, choice) => act(who, (api, ctx) => api.choose(choice, ctx));
	const results = await Promise.allSettled([change(reader, allow), change(second, { ...allow, end: "hour" })]);
	expect(results.map(r => r.status).sort()).toEqual(["fulfilled", "rejected"]);
	const before = Date.now();
	const chosen = await change(reader, { expectedRevision: 1, mode: "allowed", end: "minutes" });
	expect(chosen.until).toBeGreaterThanOrEqual(before + 15 * 60_000);
	expect(chosen.until).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
	vi.spyOn(Date, "now").mockReturnValue(chosen.until);
	try {
		await act(second, async (api, ctx) => {
			expect(await api.sync({}, ctx)).toEqual({ now: chosen.until, revision: 3 });
			expect(await until(api.current, p => p?.revision === 3, ctx)).toEqual({ revision: 3, mode: "ask", until: null });
			await expect(api.choose({ ...allow, expectedRevision: 2 }, ctx)).rejects.toThrow();
		});
	} finally { vi.restoreAllMocks(); }
});

test("all six display durations use server time; permanent removal clears only that reader", async () => {
	const reader = await person(server, { name: "Temporary display reader" }, context);
	const signed = await signedIn(reader);
	const change = choice => act(signed, (api, ctx) => api.choose(choice, ctx));
	let revision = 0;
	for (const [end, mins] of [["hour", 60], ["takeBack", null], ["minutes", 15], ["hours", 240], ["day", 1440], ["week", 10080]]) {
		const from = Date.now();
		const result = await change({ ...allow, expectedRevision: revision++, end });
		expect(result).toMatchObject({ revision, mode: "allowed" });
		if (mins === null) expect(result.until).toBeNull();
		else {
			expect(result.until).toBeGreaterThanOrEqual(from + mins * 60_000);
			expect(result.until).toBeLessThanOrEqual(Date.now() + mins * 60_000);
		}
	}
	const local = run => server.host.root(async ctx => run(await ctx.get(PermissionStore, {}), ctx), context);
	const rows = person => local(async (store, ctx) => (await store.displays.of.page({ person }, 1, ctx)).items);
	const remaining = await rows(as.person);
	expect(await rows(reader.person)).toHaveLength(1);
	const client = await server.client(as, context);
	await client.root(async ctx => (await ctx.get(AllPeople, {})).removePerson({ person: reader.person }, ctx), context);
	await expect.poll(() => rows(reader.person), { timeout: 3000 }).toEqual([]);
	expect(await rows(as.person)).toEqual(remaining);
	await expect(local((store, ctx) => store.chooseDisplay({ person: reader.person, choice: allow }, ctx))).rejects.toThrow();
	expect(await rows(reader.person)).toEqual([]);
});
