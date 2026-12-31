import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { AllPeople, BACKGROUND_CONTEXT as context, callerKeyOf, until, uuidv7, withTicks, Workspace } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { Gives, makeWorkspace, OneThing, PersonsRemoved, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { withChordHost } from "@earendil-works/pi-roam/v1/worker";
import { InlineDisplay } from "../media-display.ts";
import { MediaPermissions, RegisterMediaRequest } from "../media-permissions.ts";
import { PermissionStore } from "../media-permission-store.ts";
import { ProjectMedia, readMedia, RegisterOriginalMedia, RegisterProjectMedia } from "../media.ts";
import { extension } from "./authored.mjs";

let plugin, server, as, cwd, pi, session, other, machine, worker, reader, image, folder;
// Old private-file assertions still exercise the real file checks with an explicit one-view display intent.
const call = (client, contract, action, args, workspace = session) => client.root(async ctx => {
	const input = contract === MediaPermissions && (action === "issue" || action === "reopen")
		? { display: { revision: 0, mode: "once-in-view" }, ...args } : args;
	return (await ctx.get(contract, { workspace }))[action](input, ctx);
}, context);
const query = (kind = "image") => ({ id: uuidv7(), conversation: "1", kind });

const read = (action, args) => call(reader, MediaPermissions, action, args);
async function request(kind) {
	const q = query(kind);
	await call(worker, RegisterMediaRequest, "register", q);
	return { ...q, machine };
}

// Use the test server's host directly: short-lived test WebSockets would time out when we advance the server clock.
const actingAs = principal => ({ root: run => server.host.root(run, context, { principal }) });

// A real Pi test-page sign-in also authenticates the resulting HTTP transfer.
async function signedIn(person) {
	const principal = await server.host.root(async ctx => {
		const signIns = await ctx.get(SignIns, {});
		const { token } = await signIns.issue({ person: person.person, name: person.name, provider: "test",
			subject: person.person, label: "Disposable preview", kind: "browser" }, ctx);
		return signIns.verify(token, ctx);
	}, context);
	return actingAs(principal);
}

beforeAll(async () => {
	plugin = await mkdtemp(join(tmpdir(), "genui-permission-test-"));
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	server = await testServer({ plugins: [plugin] }, context);
	as = await owner(server, context);
	cwd = join(server.home, "work");
	folder = join(server.home, "photos");
	image = join(folder, "example.png");
	await mkdir(cwd);
	await mkdir(folder);
	await cp("tests/fixtures/picture-preview.png", image);
	await server.host.root(async ctx => {
		const things = await ctx.get(Things, {});
		pi = await things.pi({}, ctx);
		machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
		const make = async name => (await makeWorkspace(things, SessionWorkspace, {
			workspace: pi, name, by: { kind: "person", person: as.person },
			input: { location: { kind: "folder", location: { machine, folder: cwd } } },
		}, ctx)).workspace;
		session = await make("Outside preview");
		other = await make("Other session");
	}, context);
	worker = actingAs({ kind: "worker", session });
	reader = await signedIn(as);
}, 60_000);

afterAll(async () => {
	await server?.close(context);
	if (plugin) await rm(plugin, { recursive: true, force: true });
	expect(server?.errors.length ?? 0).toBe(0);
}, 30_000);

test("the author receives a path-free request and no ability to pick or approve", async () => {
	const guide = extension(undefined, session);
	const name = "son__genui__request_media";
	expect(await guide.sections[0].render({})).toContain(name);
	const tool = guide.tools.find(tool => tool.name === name);
	const id = uuidv7();
	const execute = args => tool.execute(args, { conversationId: "1", memo: async () => id }, withChordHost(worker, context));
	const args = { kind: "image", label: "Reader's ``` screenshot" };
	const { structuredOutput } = await execute(args);
	const match = /```genui-media\n([^`\n]+)\n```$/.exec(structuredOutput);
	expect(readMedia(match[1])).toEqual({ requestRef: id, ...args });
	expect((await execute(args)).structuredOutput).toBe(structuredOutput);
	for (const extra of [{ path: image }, { label: image }, { person: "somebody" }, { mode: "once" }])
		await expect(execute({ ...args, ...extra })).rejects.toThrow();
});

test("agent-selected originals keep registration separate from display and private choices", async () => {
	const guide = extension(undefined, session);
	const name = "son__genui__original_media";
	const tool = guide.tools.find(tool => tool.name === name);
	expect(tool).toBeDefined();
	expect(await guide.sections[0].render({})).toContain(name);
	const q = query();
	const args = { ...q, cwd, path: image };
	const run = patch => tool.execute({ kind: q.kind, label: "Chosen picture", path: image, ...patch },
		{ conversationId: q.conversation, env: { cwd }, memo: async () => q.id }, withChordHost(worker, context));
	const { structuredOutput } = await run({});
	expect(structuredOutput).not.toContain(server.home);
	expect(readMedia(structuredOutput.split("\n").at(-2))).toEqual({ kind: "image", label: "Chosen picture", projectRef: q.id });
	for (const patch of [{ label: image }, { caption: image }, { label: "https://example.invalid" }, { mode: "session" }])
		await expect(run(patch)).rejects.toThrow();
	expect(await call(worker, RegisterOriginalMedia, "register", args)).toBe(q.id);
	await expect(call(reader, RegisterOriginalMedia, "register", args)).rejects.toThrow();
	await expect(call(worker, RegisterOriginalMedia, "register", args, other)).rejects.toThrow();
	await expect(call(worker, RegisterProjectMedia, "register", args)).rejects.toThrow();
	const second = join(folder, "different.png");
	const project = join(cwd, "inside.png");
	await cp(image, second);
	await cp(image, project);
	await expect(call(worker, RegisterOriginalMedia, "register", { ...args, path: second })).rejects.toThrow();
	for (const patch of [{ path: project }, { cwd: folder }, { kind: "video" }, { conversation: "2" }])
		await expect(call(worker, RegisterOriginalMedia, "register", { ...args, id: uuidv7(), ...patch })).rejects.toThrow();
	const resolve = display => reader.root(async ctx => (await ctx.get(ProjectMedia, {
		workspace: session, conversation: q.conversation, machine,
	})).resolve({ id: q.id, kind: q.kind, display }, ctx), context);
	await expect(resolve({ mode: "allowed", revision: 0 })).rejects.toThrow();
	expect(await resolve({ mode: "once-in-view", revision: 0 })).toBe(image);
	await withCurrent(reader, current => expect(current().grants).toEqual([]));
});

test("only the session worker registers requests and cannot change a request on replay", async () => {
	const q = query();
	expect(await call(worker, RegisterMediaRequest, "register", q)).toBe(q.id);
	expect(await call(worker, RegisterMediaRequest, "register", q)).toBe(q.id);
	await expect(call(reader, RegisterMediaRequest, "register", query())).rejects.toThrow();
	await expect(call(worker, RegisterMediaRequest, "register", query(), other)).rejects.toThrow();
	for (const patch of [{ kind: "video" }, { machine }, { file: image }, { conversation: "2" }])
		await expect(call(worker, RegisterMediaRequest, "register", { ...q, ...patch })).rejects.toThrow();
});

test("one reader's deliberate approval issues one image link across racing tabs", async () => {
	const q = await request();
	const who = await signedIn(as);
	const invoke = (action, args) => call(who, MediaPermissions, action, args);
	await expect(call(worker, MediaPermissions, "inspect", q)).rejects.toThrow();
	expect(await read("inspect", q)).toEqual({ status: "pending", version: 0 });
	const first = await invoke("prepare", { ...q, version: 0, file: image });
	const second = await invoke("prepare", { ...q, version: 0, file: image });
	expect(first.file).toBe(image);
	const approvals = await Promise.allSettled([first, second].map(({ reviewId }) => invoke("issue", { reviewId, mode: "once" })));
	expect(approvals.map(a => a.status).sort()).toEqual(["fulfilled", "rejected"]);
	const result = approvals.find(a => a.status === "fulfilled").value;
	expect(result.file).toBe(image);
	const download = () => fetch(new URL(result.url, `http://127.0.0.1:${server.port}`));
	const response = await download();
	expect(response.status).toBe(200);
	expect(Buffer.from(await response.arrayBuffer()).equals(await readFile(image))).toBe(true);
	expect((await download()).ok).toBe(false);
	expect(await read("inspect", q)).toEqual({ status: "used", version: 1 });
	await expect(read("reopen", q)).rejects.toThrow();
	await expect(read("prepare", { ...q, version: 1, file: image })).rejects.toThrow();
});

test("an approved folder covers a new explicit pick and can be taken back across cards", async () => {
	const q = await request();
	const next = await request();
	const nested = join(folder, "more");
	const outside = join(server.home, "photos-other");
	await mkdir(nested);
	await mkdir(outside);
	const sibling = join(nested, "second.png");
	await cp(image, sibling);
	await cp(image, join(outside, "second.png"));
	const review = await read("prepare", { ...q, file: image, folder, version: 0 });
	expect(review.folder).toBe(folder);
	const { grant } = await read("issue", { reviewId: review.reviewId, mode: "session", end: "takeBack" });
	expect(grant).toMatchObject({ path: folder, scope: "folder", machine, until: null });
	expect((await read("reopen", q)).file).toBe(image);
	const unrelated = await read("prepare", { ...next, file: join(outside, "second.png"), version: 0 });
	expect(unrelated.covered).toBeUndefined();
	await expect(read("issue", { reviewId: unrelated.reviewId, mode: "reuse" })).rejects.toThrow();
	const pick = await read("prepare", { ...next, file: sibling, version: 0 });
	expect(pick.covered).toEqual(grant);
	expect((await read("issue", { reviewId: pick.reviewId, mode: "reuse" })).file).toBe(sibling);
	await read("revoke", { grantId: grant.id });
	for (const target of [q, next]) {
		expect((await read("inspect", target)).status).toBe("revoked");
		await expect(read("reopen", target)).rejects.toThrow();
	}
});

async function withCurrent(client, run, workspace = session) {
	return client.root(async ctx => {
		const held = await ctx.get(MediaPermissions, { workspace });
		const watch = await held.current.watch(ctx);
		watch.start(async () => {});
		try { return await run(() => held.current.value); } finally { await watch.stop(); }
	}, context);
}

async function allow(q, file, end = "hour", client = reader) {
	const { reviewId } = await call(client, MediaPermissions, "prepare", { ...q, file, version: 0 });
	return (await call(client, MediaPermissions, "issue", { reviewId, mode: "session", end })).grant;
}

test("a copied request, guessed identity, other machine, or lost session access confers nothing", async () => {
	const q = await request();
	for (const patch of [{ id: uuidv7() }, { machine: uuidv7() }, { kind: "video" }, { conversation: "2" }, { person: as.person }])
		await expect(read("inspect", { ...q, ...patch })).rejects.toThrow();
	await expect(call(reader, MediaPermissions, "inspect", q, other)).rejects.toThrow();
	const guest = await person(server, { name: "Guest", in: [session], role: "viewer" }, context);
	const client = await signedIn(guest);
	const guestCall = (method, args) => call(client, MediaPermissions, method, args);
	const grant = await allow(q, image);
	expect(await guestCall("inspect", q)).toEqual({ status: "pending", version: 0 });
	await withCurrent(client, current => expect(current().grants).toEqual([]));
	await withCurrent(reader, current => expect(current().grants).toEqual([]), other);
	await expect(guestCall("reopen", q)).rejects.toThrow();
	await expect(guestCall("prepare", { ...q, version: 0, file: image })).rejects.toThrow(/unavailable/i);
	await guestCall("revoke", { grantId: grant.id });
	await guestCall("deny", { ...q, version: 0 });
	expect((await guestCall("inspect", q)).status).toBe("denied");
	expect((await read("inspect", q)).grant).toEqual(grant);
	await reader.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: session }), "share")
		.unsetRole({ party: { kind: "person", person: guest.person } }, ctx), context);
	await expect(guestCall("inspect", q)).rejects.toThrow();
	const stored = await server.host.root(async ctx => (await ctx.get(PermissionStore, {}))
		.inspect({ reader: { workspace: session, person: guest.person }, target: q }, ctx), context);
	expect(stored.decision.status).toBe("denied");
	await read("revoke", { grantId: grant.id });
});

test("the picker starts at this reader's current workspace folders, never a synthetic uploads entry", async () => {
	const q = await request();
	const guest = await person(server, { name: "Picker reader", in: [session], role: "viewer" }, context);
	const viewer = await signedIn(guest);
	const roots = () => call(viewer, MediaPermissions, "readFolders", q);
	const { env, uploads } = await previewMachine();
	const uploadsInfo = () => env.fileInfo(join(uploads, session), context);
	expect((await uploadsInfo()).error?.code).toBe("not_found");
	expect(await roots()).toEqual([cwd]);
	expect(await read("readFolders", q)).toEqual([]);
	await expect(call(worker, MediaPermissions, "readFolders", q)).rejects.toThrow();
	await expect(call(reader, MediaPermissions, "readFolders", q, other)).rejects.toThrow();
	for (const patch of [{ id: uuidv7() }, { machine: uuidv7() }, { kind: "video" }, { conversation: "2" }, { person: as.person }])
		await expect(call(viewer, MediaPermissions, "readFolders", { ...q, ...patch })).rejects.toThrow();
	try {
		await move(folder);
		await expect.poll(roots).toEqual([folder]);
		await move(server.home);
		await expect.poll(roots).toEqual([server.home]);
		await expect(call(viewer, MediaPermissions, "prepare", { ...q, file: image, folder: server.home, version: 0 })).rejects.toThrow();
	} finally { await move(cwd); }
	await expect.poll(roots).toEqual([cwd]);
	expect((await uploadsInfo()).error?.code).toBe("not_found");
	await withCurrent(viewer, async current => expect(current()).toEqual({ revision: 0, grants: [] }));
	await reader.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: session }), "share")
		.unsetRole({ party: { kind: "person", person: guest.person } }, ctx), context);
	await expect(roots()).rejects.toThrow();
});

test("a missing uploads entry does not hide the last real picker folder", async () => {
	const q = await request();
	const viewer = await signedIn(await person(server, { name: "Read without uploads", in: [session], role: "viewer" }, context));
	const { env, uploads } = await previewMachine();
	const resolve = env.canonicalPath.bind(env);
	const held = vi.spyOn(env, "canonicalPath").mockImplementation(async (path, ctx) => {
		if (path === join(uploads, session)) throw new Error("Synthetic uploads unavailable");
		return resolve(path, ctx);
	});
	try {
		await viewer.root(async ctx => {
			const files = await ctx.get(Files, { workspace: session, machine });
			const watch = await files.access.watch(ctx);
			try {
				expect(watch.value).toEqual({ kind: "read", folders: [cwd] });
				expect(await call(viewer, MediaPermissions, "readFolders", q)).toEqual([cwd]);
			} finally { await watch.stop(); }
		}, context);
	} finally { held.mockRestore(); }
	await call(viewer, MediaPermissions, "deny", { ...q, version: 0 });
	await expect(call(viewer, MediaPermissions, "readFolders", q)).rejects.toThrow();
});

test("denial wins against stale drafts; no draft works from a different sign-in or beyond its lifetime", async () => {
	const q = await request();
	const draft = { ...q, file: image, version: 0 };
	const { reviewId } = await read("prepare", draft);
	const approve = { mode: "once", reviewId };
	const phone = await signedIn(as);
	await expect(call(phone, MediaPermissions, "issue", approve)).rejects.toThrow();
	await call(phone, MediaPermissions, "deny", { ...q, version: 0 });
	await expect(read("issue", approve)).rejects.toThrow();
	await expect(read("prepare", { ...draft, version: 1 })).rejects.toThrow();
	expect(await read("inspect", q)).toEqual({ status: "denied", version: 1 });
	const next = await request();
	const stale = await read("prepare", { ...next, file: image, version: 0 });
	const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 6 * 60_000);
	try { await expect(read("issue", { mode: "once", reviewId: stale.reviewId })).rejects.toThrow(); }
	finally { clock.mockRestore(); }
	expect(await read("inspect", next)).toEqual({ status: "pending", version: 0 });
});

test("only a visible, canonical, reachable file of the requested kind is reviewable", async () => {
	const q = await request();
	const draft = { ...q, file: image, version: 0 };
	const hidden = join(folder, ".hidden");
	const link = join(folder, "linked.png");
	const linkFolder = join(server.home, "alias");
	const dir = join(folder, "folder.png");
	await mkdir(dir);
	await mkdir(hidden);
	await cp(image, join(hidden, "test.png"));
	await cp(image, join(folder, ".hidden.png"));
	await cp(image, join(folder, "wrong.webm"));
	await cp(image, join(folder, "unsafe.svg"));
	await symlink(image, link);
	await symlink(folder, linkFolder, "dir");
	for (const file of [
		dir, link, join(linkFolder, "example.png"), join(hidden, "test.png"), join(folder, ".hidden.png"),
		join(folder, "wrong.webm"), join(folder, "unsafe.svg"), `${folder}/../photos/example.png`,
		`${folder}//example.png`, join(folder, "missing.png"),
	]) {
		await expect(read("prepare", { ...draft, file })).rejects.toThrow(/unavailable/i);
		await expect(call(worker, RegisterOriginalMedia, "register", { ...query(), cwd, path: file })).rejects.toThrow();
	}
	for (const scope of [cwd, image, linkFolder, server.home, "/"])
		await expect(read("prepare", { ...draft, folder: scope })).rejects.toThrow(/unavailable/i);
	for (const file of ["relative.png", "https://example.invalid/image.png"]) await expect(read("prepare", { ...draft, file })).rejects.toThrow();
	for (const args of [{ mode: "once" }, { mode: "reuse" }, { mode: "session" }, { mode: "session", end: "forever" }]) {
		const { reviewId } = await read("prepare", { ...draft, folder });
		await expect(read("issue", { ...args, reviewId })).rejects.toThrow();
	}
	expect(await read("inspect", q)).toEqual({ status: "pending", version: 0 });
});

test("a special file with a supported extension cannot be selected", async () => {
	const q = await request();
	const file = join(folder, "socket.png");
	const socket = createServer();
	try {
		socket.listen(file);
		await once(socket, "listening");
		await expect(read("prepare", { ...q, version: 0, file })).rejects.toThrow(/unavailable/i);
	} finally { await socket[Symbol.asyncDispose](); }
});

test("a file grant never covers a sibling, a stale pick, or a replaced link", async () => {
	const q = await request();
	const file = join(folder, "replacement.png");
	await cp(image, file);
	const review = await read("prepare", { ...q, file, version: 0 });
	await writeFile(file, "changed after selection");
	await expect(read("issue", { mode: "once", reviewId: review.reviewId })).rejects.toThrow();
	await cp(image, file);
	const grant = await allow(q, file);
	const next = await request();
	const stale = await read("prepare", { ...next, version: 0, file });
	expect(stale.covered).toEqual(grant);
	expect((await read("prepare", { ...next, version: 0, file: image })).covered).toBeUndefined();
	await rm(file);
	await symlink(image, file);
	await expect(read("reopen", q)).rejects.toThrow();
	await rm(file);
	await cp(image, file);
	expect((await read("reopen", q)).file).toBe(file);
	await read("revoke", { grantId: grant.id });
	await expect(read("issue", { mode: "reuse", reviewId: stale.reviewId })).rejects.toThrow();
	expect((await read("inspect", next)).status).toBe("pending");
});

test.each(["once", "session"])("%s video supports original-byte ranges but used or revoked approvals cannot renew", async mode => {
	const q = await request("video");
	const file = join(folder, "clip #1.webm");
	const bytes = await readFile("tests/fixtures/silent-preview.webm");
	await writeFile(file, bytes);
	const who = await signedIn(as);
	const { reviewId } = await call(who, MediaPermissions, "prepare", { ...q, version: 0, file });
	const issued = await call(who, MediaPermissions, "issue", { reviewId, mode, ...(mode === "session" && { end: "minutes" }) });
	const url = new URL(issued.url, `http://127.0.0.1:${server.port}`);
	for (const offset of [0, 256, 512]) {
		if (offset === 256 && mode === "session") await read("revoke", { grantId: issued.grant.id });
		const response = await fetch(url, { headers: { Range: `bytes=${offset}-${offset + 63}` } });
		expect(response.status).toBe(206);
		expect(Buffer.from(await response.arrayBuffer()).equals(bytes.subarray(offset, offset + 64))).toBe(true);
	}
	await expect(read("reopen", q)).rejects.toThrow();
});

test("the six server deadlines and live expiry are independent of the tab that approved", async () => {
	for (const [end, span] of [["hour", 60], ["takeBack", null], ["minutes", 15], ["hours", 240], ["day", 1440], ["week", 10080]]) {
		const q = await request();
		const before = Date.now();
		const grant = await allow(q, image, end);
		if (span === null) expect(grant.until).toBeNull();
		else {
			expect(grant.until).toBeGreaterThanOrEqual(before + span * 60_000);
			expect(grant.until).toBeLessThanOrEqual(Date.now() + span * 60_000);
		}
		await read("revoke", { grantId: grant.id });
	}
	const phone = await signedIn(as);
	await withCurrent(phone, async current => {
		const q = await request();
		const grant = await allow(q, image, "minutes");
		await expect.poll(() => current().grants).toEqual([grant]);
		const realNow = Date.now;
		// Move the server close to the deadline and trigger a new watch update. The final interval runs in real time.
		const shift = grant.until - realNow() - 450;
		const clock = vi.spyOn(Date, "now").mockImplementation(() => realNow() + shift);
		try {
			const other = await allow(await request(), image, "takeBack");
			await expect.poll(() => current().grants).toEqual([grant, other]);
			await expect.poll(() => current().grants).toEqual([other]);
			expect((await read("inspect", q)).status).toBe("expired");
			await expect(read("reopen", q)).rejects.toThrow();
			await read("revoke", { grantId: other.id });
		} finally { clock.mockRestore(); }
		expect((await read("inspect", q)).status).toBe("expired");
	});
});

async function previewMachine() {
	const keep = (await server.host.registry(MachineConnections, context)).value;
	return server.host.root(async ctx => reachMachine(await ctx.get(Things, {}), keep, session, machine, ctx), context);
}

// Hold one real machine operation, never the completed result. No transfer addresses enter failure output.
async function duringFileCheck(start, meanwhile, afterClaim = false) {
	const { env } = await previewMachine();
	const entered = Promise.withResolvers(), resume = Promise.withResolvers();
	const open = env.openBinaryReader.bind(env);
	const held = vi.spyOn(env, "openBinaryReader");
	if (afterClaim) held.mockImplementationOnce(open);
	held.mockImplementationOnce(async (...args) => {
		entered.resolve();
		await resume.promise;
		return open(...args);
	});
	const outcome = start().then(() => "resolved", () => "rejected");
	try {
		await entered.promise;
		await meanwhile();
	} finally {
		resume.resolve();
		held.mockRestore();
	}
	return outcome;
}

test.each(["once", "session"])("a %s review that expires during the file check cannot be claimed", async mode => {
	const q = await request();
	const { reviewId } = await read("prepare", { ...q, version: 0, file: image });
	const clock = vi.spyOn(Date, "now");
	try {
		const result = await duringFileCheck(
			() => read("issue", { reviewId, mode, ...(mode === "session" && { end: "takeBack" }) }),
			() => clock.mockReturnValue(Date.now() + 6 * 60_000),
		);
		expect(result).toBe("rejected");
		expect(await read("inspect", q)).toEqual({ status: "pending", version: 0 });
		await withCurrent(reader, current => expect(current().grants).toEqual([]));
	} finally { clock.mockRestore(); }
});

async function move(folder) {
	const thing = await server.host.root(async ctx => {
		const callerKey = callerKeyOf({ kind: "person", person: as.person });
		const given = await ctx.get(Gives, { workspace: session, callerKey });
		return Object.entries(given.answers.value).find(([, row]) => row.kind === AgentKind.name && row.depth === 0)[0];
	}, context);
	await reader.root(async ctx => withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing }), "configure")
		.moveLocation({ conversation: "1", location: { machine, folder } }, ctx), context);
}

test.each(["once", "session"])("a placement change before the %s claim leaves no decision behind", async mode => {
	const viewer = await person(server, { name: "Reader", in: [session], role: "viewer" }, context);
	const client = await signedIn(viewer);
	const invoke = (action, args) => call(client, MediaPermissions, action, args);
	const q = await request();
	const file = join(cwd, "permitted.png");
	await cp(image, file);
	const { reviewId } = await invoke("prepare", { ...q, file, version: 0 });
	try {
		const outcome = await duringFileCheck(
			() => invoke("issue", { reviewId, mode, ...(mode === "session" && { end: "takeBack" }) }),
			() => move(folder),
		);
		expect(outcome).toBe("rejected");
	} finally { await move(cwd); }
	expect(await invoke("inspect", q)).toEqual({ status: "pending", version: 0 });
	await withCurrent(client, current => expect(current().grants).toEqual([]));
});

test("a late inspection cannot return an active binding after revocation", async () => {
	const q = await request();
	const grant = await allow(q, image);
	const outcome = await duringFileCheck(() => read("inspect", q), () => read("revoke", { grantId: grant.id }));
	expect(outcome).toBe("rejected");
	expect((await read("inspect", q)).status).toBe("revoked");
});

test("a late review cannot outlive denial or report coverage taken back meanwhile", async () => {
	const q = await request();
	const grant = await allow(q, image);
	const next = await request();
	const prepare = () => read("prepare", { ...next, file: image, version: 0 });
	const afterRevoke = await duringFileCheck(prepare, () => read("revoke", { grantId: grant.id }));
	const afterDeny = await duringFileCheck(prepare, () => read("deny", { ...next, version: 0 }));
	expect([afterRevoke, afterDeny]).toEqual(["rejected", "rejected"]);
	expect((await read("inspect", next)).status).toBe("denied");
});

test("a wake one millisecond early is rearmed for the next two independent deadlines", async () => {
	const realNow = Date.now;
	let shift = 0;
	let ceiling = Infinity;
	const clock = vi.spyOn(Date, "now").mockImplementation(() => Math.min(realNow() + shift, ceiling));
	try {
		await withCurrent(reader, async current => {
			const q = await request(), later = await request(), unrelated = await request();
			const file = join(folder, "next.png");
			await cp(image, file);
			const first = await allow(q, image, "minutes");
			shift = 600;
			const second = await allow(later, file, "minutes");
			await expect.poll(() => current().grants).toEqual([first, second]);
			// Re-evaluate both deadlines with a short interval remaining. Let the first wake see a clock correction.
			shift = first.until - realNow() - 350;
			ceiling = first.until - 1;
			await read("deny", { ...unrelated, version: 0 });
			await new Promise(resolve => setTimeout(resolve, 500));
			expect(current().grants).toEqual([first, second]);
			ceiling = second.until - 1;
			await expect.poll(() => current().grants).toEqual([second]);
			ceiling = Infinity;
			await expect.poll(() => current().grants).toEqual([]);
		});
	} finally { clock.mockRestore(); }
});

test("sync reports only this signed-in reader's server time and watch revision", async () => {
	const client = await signedIn(await person(server, { name: "Private reader", in: [session], role: "viewer" }, context));
	const sync = (who, workspace = session) => call(who, MediaPermissions, "sync", {}, workspace);
	await expect(sync(worker)).rejects.toThrow();
	await expect(call(reader, MediaPermissions, "sync", { person: as.person })).rejects.toThrow();
	await withCurrent(reader, async current => {
		const { revision } = current();
		const before = Date.now();
		const sample = await sync(reader);
		expect(sample.now).toBeGreaterThanOrEqual(before);
		expect(sample.now).toBeLessThanOrEqual(Date.now());
		expect(sample).toEqual({ now: expect.any(Number), revision });
		expect(current().grants).toEqual([]);
		const grant = await allow(await request(), image);
		expect((await sync(reader)).revision).toBeGreaterThan(revision);
		expect((await sync(reader)).revision).toBe(current().revision);
		expect(current().grants).toEqual([grant]);
		expect((await sync(client)).revision).toBe(0);
		expect((await sync(reader, other)).revision).toBe(0);
		await read("revoke", { grantId: grant.id });
		expect((await sync(reader)).revision).toBe(current().revision);
		expect(current().grants).toEqual([]);
	});
});

test("a response lost after issuance cannot silently retry a once approval", async () => {
	const q = await request();
	const { reviewId } = await read("prepare", { ...q, file: image, version: 0 });
	const approve = () => read("issue", { mode: "once", reviewId });
	try {
		const outcome = await duringFileCheck(approve, async () => {
			expect((await read("inspect", q)).status).toBe("used");
			await move(folder);
		}, true);
		expect(outcome).toBe("rejected");
	} finally { await move(cwd); }
	await expect(approve()).rejects.toThrow();
	await expect(read("reopen", q)).rejects.toThrow();
	expect(await read("inspect", q)).toEqual({ status: "used", version: 1 });
});

test("removing a person clears private media across sessions without losing another reader or the shared requests", async () => {
	const guest = await person(server, { name: "Temporary viewer", in: [session, other], role: "viewer" }, context);
	const viewer = await signedIn(guest);
	const file = join(cwd, "temporary.png");
	await cp(image, file);
	const q = await request();
	const survivor = await allow(q, image, "takeBack");
	await allow(q, file, "takeBack", viewer);
	const second = query();
	await call(actingAs({ kind: "worker", session: other }), RegisterMediaRequest, "register", second, other);
	const denied = { ...second, machine };
	await call(viewer, MediaPermissions, "deny", { ...denied, version: 0 }, other);
	const pending = await request();
	const prepare = () => call(viewer, MediaPermissions, "prepare", { ...pending, version: 0, file });
	const stale = await prepare();
	const held = await prepare();
	const issue = draft => call(viewer, MediaPermissions, "issue", { reviewId: draft.reviewId, mode: "session", end: "takeBack" });
	const privateState = () => server.host.root(async ctx => {
		const store = await ctx.get(PermissionStore, {});
		const rows = [];
		for (const [workspace, target] of [[session, q], [other, denied], [session, pending]]) {
			const reader = { workspace, person: guest.person };
			const { decision } = await store.inspect({ reader, target }, ctx);
			rows.push([decision.status, (await store.policies.of.page(reader, 1, ctx)).items.length]);
		}
		return rows;
	}, context);
	const cleared = [["pending", 0], ["pending", 0], ["pending", 0]];
	expect(await privateState()).toEqual([["active", 1], ["denied", 1], ["pending", 1]]);
	const ownerClient = await server.client(as, context);
	const outcome = await duringFileCheck(() => issue(held), async () => {
		await ownerClient.root(async ctx => (await ctx.get(AllPeople, {})).removePerson({ person: guest.person }, ctx), context);
		await expect.poll(privateState, { timeout: 3000 }).toEqual(cleared);
	});
	expect(outcome).toBe("rejected");
	await expect(issue(stale)).rejects.toThrow();
	await expect(call(viewer, MediaPermissions, "reopen", q)).rejects.toThrow();
	expect(await privateState()).toEqual(cleared);
	const steps = (await server.host.registry(PersonsRemoved, context)).value;
	const cleanup = [...steps.values()].find(entry => entry.type === PermissionStore.name);
	await cleanup.value([guest.person], context);
	expect(await privateState()).toEqual(cleared);
	expect(server.errors.length).toBe(0);
	server = await server.restart(context);
	reader = await signedIn(as);
	expect(await privateState()).toEqual(cleared);
	expect((await read("reopen", q)).grant).toEqual(survivor);
	expect((await call(reader, MediaPermissions, "inspect", denied, other)).status).toBe("pending");
	await read("revoke", { grantId: survivor.id });
}, 15_000);

test("a delayed decision reaching the store after removal cannot recreate private rows", async () => {
	const target = await request();
	const guest = await person(server, { name: "Late decision", in: [session], role: "viewer" }, context);
	const key = { workspace: session, person: guest.person };
	const decision = { reader: key, target, version: 0, choice: { mode: "deny" } };
	await reader.root(async ctx => (await ctx.get(AllPeople, {})).removePerson({ person: guest.person }, ctx), context);
	await server.host.root(async ctx => {
		const store = await ctx.get(PermissionStore, {});
		await expect(store.decide(decision, ctx)).rejects.toThrow(/unavailable/i);
		expect((await store.inspect({ reader: key, target }, ctx)).decision.status).toBe("pending");
		expect((await store.policies.of.page(key, 1, ctx)).items).toHaveLength(0);
	}, context);
});

test("archive and restart retain a session binding; permanent removal erases both registration and policy", async () => {
	const origin = actingAs({ kind: "worker", session: other });
	const target = query();
	await call(origin, RegisterMediaRequest, "register", target, other);
	const q = { ...target, machine };
	const invoke = (action, args) => call(reader, MediaPermissions, action, args, other);
	const { reviewId } = await invoke("prepare", { ...q, file: image, version: 0 });
	const { grant } = await invoke("issue", { reviewId, mode: "session", end: "takeBack" });
	const change = (action, args = {}) => reader.root(async ctx => withTicks(await ctx.get(Workspace, { workspace: pi }), "move")
		[action]({ workspace: other, ...args }, ctx), context);
	const key = { workspace: other, person: as.person };
	const policies = () => server.host.root(async ctx => (await (await ctx.get(PermissionStore, {})).policies.of.page(key, 1, ctx)).items.length, context);
	const stored = () => server.host.root(async ctx => (await ctx.get(PermissionStore, {})).inspect({ reader: key, target: q }, ctx), context);
	await change("archiveWorkspace", { archived: true });
	await change("archiveWorkspace", { archived: false });
	expect((await invoke("reopen", q)).grant).toEqual(grant);
	expect(server.errors.length).toBe(0);
	server = await server.restart(context);
	reader = await signedIn(as);
	expect((await invoke("reopen", q)).grant).toEqual(grant);
	expect((await stored()).decision.status).toBe("active");
	expect(await policies()).toBe(1);
	const temporary = await person(server, { name: "Reader of removed session", in: [other], role: "viewer" }, context);
	const displayReader = await signedIn(temporary);
	const display = (action, input) => displayReader.root(async ctx => (await ctx.get(InlineDisplay, {}))[action](input, ctx));
	await display("choose", { expectedRevision: 0, mode: "allowed", end: "takeBack" });
	await change("removeWorkspace");
	await expect.poll(policies, { timeout: 5000 }).toBe(0);
	expect(await display("sync", {})).toMatchObject({ revision: 1 });
	await expect(stored()).rejects.toThrow();
	await expect(invoke("reopen", q)).rejects.toThrow();
	await expect(server.host.root(async ctx => (await ctx.get(PermissionStore, {}))
		.register({ workspace: other, target: q }, ctx), context)).rejects.toThrow(/unavailable/i);
	await expect(stored()).rejects.toThrow();
}, 60_000);

test("blocking display before private issuance leaves the claim unspent", async () => {
	const q = await request();
	const { reviewId } = await read("prepare", { ...q, file: image, version: 0 });
	const decide = (mode, expectedRevision) => reader.root(async ctx =>
		(await ctx.get(InlineDisplay, {})).choose(mode === "allowed"
			? { mode, expectedRevision, end: "takeBack" } : { mode, expectedRevision }, ctx));
	await decide("allowed", 0);
	const issue = (id, revision) => reader.root(async ctx => (await ctx.get(MediaPermissions, { workspace: session })).issue({
		reviewId: id, mode: "once", display: { mode: "allowed", revision },
	}, ctx));
	const outcome = await duringFileCheck(() => issue(reviewId, 1), () => decide("blocked", 1));
	expect(outcome).toBe("rejected");
	expect(await read("inspect", q)).toEqual({ status: "pending", version: 0 });
	await decide("allowed", 2);
	const fresh = await read("prepare", { ...q, file: image, version: 0 });
	const lost = await duringFileCheck(() => issue(fresh.reviewId, 3), async () => {
		expect(await read("inspect", q)).toEqual({ status: "used", version: 1 });
		await decide("blocked", 3);
	}, true);
	expect(lost).toBe("rejected");
	expect(await read("inspect", q)).toEqual({ status: "used", version: 1 });
	await decide("allowed", 4);
	await expect(issue(fresh.reviewId, 5)).rejects.toThrow();
});

test("global display expiry at the commit fence rejects a still-fresh private review", async () => {
	const guest = await person(server, { name: "Reader near display deadline", in: [session], role: "viewer" }, context);
	const client = await signedIn(guest);
	const q = await request();
	const file = join(cwd, "display-deadline.png");
	await cp(image, file);
	const timed = await client.root(async ctx => (await ctx.get(InlineDisplay, {})).choose({
		expectedRevision: 0, mode: "allowed", end: "minutes",
	}, ctx));
	const clock = vi.spyOn(Date, "now").mockReturnValue(timed.until - 10);
	try {
		const review = await call(client, MediaPermissions, "prepare", { ...q, file, version: 0 });
		const store = server.host.store;
		const original = store.commit.bind(store);
		let fenceHit = false;
		const staged = vi.spyOn(store, "commit").mockImplementationOnce((writes, fence, ctx) => {
			fenceHit = writes.some(write => write.order === "check");
			clock.mockReturnValue(timed.until);
			return original(writes, fence, ctx);
		});
		try {
			await expect(call(client, MediaPermissions, "issue", { mode: "once", reviewId: review.reviewId,
				display: { revision: timed.revision, mode: "allowed" } })).rejects.toThrow();
			expect(fenceHit).toBe(true);
		} finally { staged.mockRestore(); }
		expect(await call(client, MediaPermissions, "inspect", q)).toEqual({ status: "pending", version: 0 });
	} finally { clock.mockRestore(); }
});

test("an outside video reference cannot extend the reader's display deadline", async () => {
	const video = join(folder, "original.webm");
	await cp("tests/fixtures/silent-preview.webm", video);
	const { id, kind, conversation } = query("video");
	await call(worker, RegisterOriginalMedia, "register", { id, kind, conversation, cwd, path: video });
	const timed = await reader.root(async ctx => {
		const policy = await ctx.get(InlineDisplay, {});
		const { revision } = await policy.sync({}, ctx);
		return policy.choose({ expectedRevision: revision, mode: "allowed", end: "minutes" }, ctx);
	});
	const resolve = () => reader.root(async ctx => (await ctx.get(ProjectMedia, { workspace: session, conversation, machine }))
		.resolve({ id, kind, display: { mode: "allowed", revision: timed.revision } }, ctx), context);
	expect(await resolve()).toBe(video);
	const clock = vi.spyOn(Date, "now").mockReturnValue(timed.until);
	try { await expect(resolve()).rejects.toThrow(); }
	finally { clock.mockRestore(); }
});
