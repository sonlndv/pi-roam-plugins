import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { BACKGROUND_CONTEXT as context, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { LiveEdit } from "../live-state.ts";
import { LiveStore } from "../live-state-store.ts";
import { PermissionStore } from "../media-permission-store.ts";
import { ProjectMediaStore } from "../project-media-server.ts";
import { InlineDisplay } from "../media-display.ts";
import { clearGenuiSession } from "../server.ts";

let plugin, server, as, ownerClient, readerClient, readerPerson, pi, machine, folder, policy;
const expected = { mode: "allowed", revision: 1, until: null };
const owners = [[ProjectMediaStore, "remove"], [PermissionStore, "remove"], [LiveStore, "removeSession"]];

beforeAll(async () => {
	plugin = await mkdtemp(join(tmpdir(), "joint-"));
	await cp(process.cwd(), plugin, { recursive: true, filter: file => !relative(process.cwd(), file) ||
		/^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), file).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	server = await testServer({ plugins: [plugin] }, context);
	as = await owner(server, context);
	ownerClient = await server.client(as, context);
	readerPerson = await person(server, { name: "Joint fixture reader" }, context);
	readerClient = await server.client(readerPerson, context);
	folder = join(server.home, "fixtures");
	await mkdir(folder);
	[pi, machine] = await server.host.root(async ctx => [
		await (await ctx.get(Things, {})).pi({}, ctx),
		await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx),
	], context);
	policy = await readerClient.root(async ctx => (await ctx.get(InlineDisplay, {}))
		.choose({ expectedRevision: 0, mode: "allowed", end: "takeBack" }, ctx), context);
	expect(policy).toEqual(expected);
}, 60_000);

afterAll(async () => {
	await server?.close(context);
	if (plugin) await rm(plugin, { force: true, recursive: true });
	expect(server?.errors ?? []).toEqual([]);
}, 30_000);

async function seed() {
	const workspace = await server.host.root(async ctx => (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, {
		workspace: pi, name: "Joint cleanup fixture", by: { kind: "person", person: as.person },
		input: { location: { kind: "folder", location: { machine, folder } } },
	}, ctx)).workspace, context);
	await ownerClient.root(async ctx => withTicks(await ctx.get(Workspace, { workspace }), "share")
		.setRole({ party: { kind: "person", person: readerPerson.person }, role: "viewer" }, ctx), context);
	const id = uuidv7();
	const reader = { workspace, person: readerPerson.person };
	const target = { id, machine, kind: "image", conversation: "1" };
	const path = join(folder, "only-synthetic.png");
	await server.host.root(async ctx => {
		const project = await ctx.get(ProjectMediaStore, {});
		await project.put({ ...target, workspace, root: folder, path }, ctx);
		const privateMedia = await ctx.get(PermissionStore, {});
		await privateMedia.register({ workspace, target }, ctx);
		await privateMedia.decide({ reader, target, version: 0, display: { revision: 1, mode: "allowed" },
			choice: { mode: "session", scope: "file", path, file: path, expires: Number.MAX_SAFE_INTEGER, end: "takeBack" },
		}, ctx);
	}, context);
	await server.host.root(async ctx => (await ctx.get(LiveEdit, { session: workspace })).create({ id,
		initial: { version: 1, title: "Synthetic Live collection", items: [] },
	}, ctx), context, { principal: { kind: "worker", session: workspace } });
	const current = () => server.host.root(async ctx => {
		const project = await ctx.get(ProjectMediaStore, {});
		const privateMedia = await ctx.get(PermissionStore, {});
		const live = await ctx.get(LiveStore, {});
		async function present(call) {
			try { await call(); return true; }
			catch (error) { if (error.code !== "forbidden") throw error; return false; }
		}
		return [await present(() => project.get({ workspace, id }, ctx)),
			await present(() => privateMedia.inspect({ reader, target }, ctx)),
			(await privateMedia.policies.of.page(reader, 1, ctx)).items.length === 1,
			(await live.collections.one.page({ session: workspace, id }, 1, ctx)).items.length === 1];
	}, context);
	expect(await current()).toEqual([true, true, true, true]);
	return { workspace, current };
}
const verifyDisplay = () => readerClient.root(async ctx => {
	const display = await ctx.get(InlineDisplay, {});
	const fresh = await display.sync({}, ctx);
	expect(fresh.revision).toBe(policy.revision);
	expect(await until(display.current, value => value?.revision === policy.revision, ctx)).toEqual(policy);
}, context);
const parent = (verb, args) => ownerClient.root(async ctx =>
	withTicks(await ctx.get(Workspace, { workspace: pi }), "move")[verb](args, ctx), context);

test("archive and role loss retain data; permanent removal clears only session data", async () => {
	const fixture = await seed();
	const other = await seed();
	await parent("archiveWorkspace", { workspace: fixture.workspace, archived: true });
	expect(await fixture.current()).toEqual([true, true, true, true]);
	await verifyDisplay();
	await parent("archiveWorkspace", { workspace: fixture.workspace, archived: false });
	await ownerClient.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: fixture.workspace }), "share")
		.unsetRole({ party: { kind: "person", person: readerPerson.person } }, ctx), context);
	expect(await fixture.current()).toEqual([true, true, true, true]);
	await verifyDisplay();
	await parent("removeWorkspace", { workspace: fixture.workspace });
	// Pi dispatches its cleanup after workspace removal has committed.
	await expect.poll(fixture.current, { timeout: 5000 }).toEqual([false, false, false, false]);
	expect(await other.current()).toEqual([true, true, true, true]);
	await verifyDisplay();
});

for (const [index, [type, method]] of owners.entries()) for (const phase of ["acquire", "remove"]) {
	test(`${type.name}: ${phase} failure does not suppress other owners; retry is idempotent`, async () => {
		const fixture = await seed();
		const reached = [];
		const fault = new Error(`Synthetic ${phase} failure`);
		await server.host.root(async ctx => {
			const get = ctx.get.bind(ctx);
			const spy = vi.spyOn(ctx, "get").mockImplementation((contract, args) => {
				reached.push(contract.name);
				if (contract === type && phase === "acquire") throw fault;
				return get(contract, args).then(ref => contract === type ? { [method]: async () => { throw fault; } } : ref);
			});
			try {
				await expect(clearGenuiSession(fixture.workspace, ctx)).rejects.toMatchObject({
					name: "AggregateError", errors: [fault],
				});
			} finally { spy.mockRestore(); }
		}, context);
		expect(reached.sort()).toEqual(owners.map(([contract]) => contract.name).sort());
		expect(await fixture.current()).toEqual([index === 0, index === 1, index === 1, index === 2]);
		await verifyDisplay();
		await server.host.root(ctx => clearGenuiSession(fixture.workspace, ctx), context);
		await server.host.root(ctx => clearGenuiSession(fixture.workspace, ctx), context);
		expect(await fixture.current()).toEqual([false, false, false, false]);
		await verifyDisplay();
	});
}
