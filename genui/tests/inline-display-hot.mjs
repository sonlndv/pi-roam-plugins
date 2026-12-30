import assert from "node:assert/strict";
import { cp, mkdir, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { arr, BACKGROUND_CONTEXT as context, int, method, obj, oneOf, opt, Server, SessionId, SIGN_IN_STORAGE, TypedPath, uuidv7 } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { PI_ROAM_CODE, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SignIns } from "@earendil-works/pi-roam/v1/server/sign-in";
import { Browser, DESKTOP } from "@earendil-works/pi-roam/v1/testing";
import { InlineDisplay } from "../media-display.ts";
import { MediaEnd, MediaGrant, MediaInspection, MediaIssue, MediaPermissions as CurrentMediaPermissions, MediaQuery, MediaReview, RegisterMediaRequest } from "../media-permissions.ts";
import { InlineUploads, MediaKind, MediaReference, ProjectMedia, RegisterProjectMedia } from "../media.ts";
import { genui } from "../plugin.ts";

// Exact 0.2.0 wire shapes; declare in the current test client’s Chord instance, not a second Node SDK copy.
const common = { version: 1, hostAddress: () => Server(), admission: obj({}) };
const legacy = {
	InlineUploads: genui.remote("inline-uploads", { ...common, params: { workspace: SessionId, machine: MachineId }, state: {},
		methods: { resolve: method(obj({ path: TypedPath, kind: MediaKind }), TypedPath) } }),
	ProjectMedia: genui.remote("project-media", { ...common, params: { workspace: SessionId, conversation: ConversationKey, machine: MachineId }, state: {},
		methods: { resolve: method(obj({ id: MediaReference, kind: MediaKind }), TypedPath) } }),
};
const queryFields = { id: MediaReference, conversation: ConversationKey, kind: MediaKind, machine: MachineId };
const version = int({ min: 0, max: Number.MAX_SAFE_INTEGER });
const MediaPermissions = genui.remote("media-permissions", { ...common, params: { workspace: SessionId },
	state: { current: obj({ revision: version, grants: arr(MediaGrant) }) },
	methods: {
		sync: method(obj({}), obj({ now: int({ min: 0 }), revision: version })),
		readFolders: method(MediaQuery, arr(TypedPath)), inspect: method(MediaQuery, MediaInspection),
		prepare: method(obj({ ...queryFields, version, file: TypedPath, folder: opt(TypedPath) }), MediaReview),
		issue: method(obj({ reviewId: MediaReference, mode: oneOf("once", "session", "reuse"), end: opt(MediaEnd) }), MediaIssue),
		deny: method(obj({ ...queryFields, version })), revoke: method(obj({ grantId: MediaReference })), reopen: method(MediaQuery, MediaIssue),
	},
});

async function baseComparisonMode() {
	// Pi's testServer only records bases in a source checkout, identified by the resolved source entry.
	// The 1.12 installed SDK throws on the skipped report fields; the 1.11 install returns its normal report.
	const { version } = JSON.parse(await readFile(join(PI_ROAM_CODE.root, "package.json"), "utf8"));
	assert.ok(version === "1.11.0" || version === "1.12.0", `Unverified Pi testing SDK version: ${version}`);
	const testing = await realpath(fileURLToPath(import.meta.resolve("@earendil-works/pi-roam/v1/testing")));
	if (testing === join(PI_ROAM_CODE.root, "src/api/v1/testing.ts")) return "recorded";
	assert.equal(testing, join(PI_ROAM_CODE.root, "dist/src/api/v1/testing.js"), "Unverified Pi testing SDK entry");
	return version === "1.12.0" ? "installed" : "legacy";
}

export async function applyWithOldDisplayClients({ plugin, t, machine, workspace, folder, image, outside, uploadDir, path, png, say }) {
	const { server, as, browser: old, origin } = t;
	const { token } = await server.host.root(async ctx => (await ctx.get(SignIns, {})).issue({
		person: as.person, name: as.name, provider: "test", subject: as.person, label: "Hot fixture control", kind: "browser",
	}, ctx), context);
	const newPage = await Browser.start();
	try {
		await newPage.size(DESKTOP);
		await newPage.open(`${origin}/_pi-roam/signed-in`);
		await newPage.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
		const upload = join(uploadDir, "12345678-old-upload.png");
		await mkdir(uploadDir, { recursive: true });
		await writeFile(upload, png);
		const id = uuidv7(), privateId = uuidv7(), pendingId = uuidv7();
		const conversation = "1", kind = "image";
		const query = { id, kind, conversation, machine };
		const worker = await server.client({ kind: "worker", session: workspace }, context);
		await worker.root(async ctx => {
			await (await ctx.get(RegisterProjectMedia, { workspace })).register({ id, conversation, cwd: folder, path: image, kind }, ctx);
			const requests = await ctx.get(RegisterMediaRequest, { workspace });
			for (const id of [privateId, pendingId]) await requests.register({ id, conversation, kind }, ctx);
		}, context);
		const client = await server.client(as, context);
		await client.root(async ctx => {
			const scopes = { workspace, machine };
			const uploadAPI = await ctx.get(legacy.InlineUploads, scopes);
			const projectAPI = await ctx.get(legacy.ProjectMedia, { ...scopes, conversation });
			const privateAPI = await ctx.get(MediaPermissions, { workspace });
			const pick = id => privateAPI.prepare({ ...query, id, version: 0, file: outside }, ctx);
			const granted = await pick(privateId);
			await privateAPI.issue({ reviewId: granted.reviewId, mode: "session", end: "takeBack" }, ctx);
			const review = await pick(pendingId);
			const resolveUpload = () => uploadAPI.resolve({ kind, path: upload }, ctx);
			const resolveProject = () => projectAPI.resolve({ id, kind }, ctx);
			const reopen = () => privateAPI.reopen({ ...query, id: privateId }, ctx);
			assert.equal(await resolveUpload(), upload);
			assert.equal(await resolveProject(), image);
			assert.equal((await reopen()).file, outside);

			await old.size(DESKTOP);
			await t.open(path);
			await say([
				{ kind, label: "Old upload", path: upload }, { kind, label: "Old project", projectRef: id },
				{ kind, label: "Old private", requestRef: privateId },
			].map(value => "```genui-media\n" + JSON.stringify(value) + "\n```").join("\n\n"));
			for (const label of ["Old upload", "Old project", "Old private"]) {
				const picture = `document.querySelector('figure[data-genui-media] img[alt="${label}"]')`;
				await old.wait(`(() => { const fig=[...document.querySelectorAll('figure[data-genui-media]')].find(f=>f.querySelector('figcaption')?.textContent===${JSON.stringify(label)}); fig?.scrollIntoView({block:'center'}); return ${picture}?.naturalWidth>0; })()`);
			}
			const oldSrc = await old.evaluate("document.querySelector('figure[data-genui-media] img[alt=\"Old project\"]').currentSrc");
			await old.evaluate("window.oldGenuiPage = true");

			// Preserve the old manifest. Include the runtime families used by both lanes on the integrated candidate.
			const facets = new Set(["catalog.ts", "server.ts", "web.tsx", "worker.ts", "plugin.ts"]);
			for (const file of await readdir(".")) {
				if (facets.has(file) || /^(?:media|project-media|live)(?:-[a-z-]+)?\.(?:tsx?|module\.css)$/.test(file))
					await cp(file, join(plugin, file));
			}
			const baseMode = await baseComparisonMode();
			const { host: runningHost, store: runningStore } = (await server.host.registry(ServerRuntime, context)).value;
			const applied = await server.apply(context);
			if (baseMode !== "installed") {
				if (baseMode === "recorded") assert.deepEqual(applied.comparison, { kind: "compared" });
				assert.deepEqual(applied.restartNeeded, []);
			} else {
				// The installed SDK deliberately throws if the skipped base-comparison fields are read.
				// This branch verifies uninterrupted plugin apply, not a source checkout's base comparison.
				console.log("Pi 1.12 installed SDK: base-file comparison unavailable; verifying the same running server across plugin apply.");
			}
			const afterApply = (await server.host.registry(ServerRuntime, context)).value;
			assert.equal(afterApply.host, runningHost, "Apply did not replace the running server host");
			assert.equal(afterApply.store, runningStore, "Apply did not replace the running store");
			assert.equal(applied.stopped, undefined);
			const failed = applied.record.steps.flatMap(step => [
				...step.hosts.filter(host => host.kind === "failed" || (host.kind === "reloaded" && host.failed.length)),
				...(step.unreported ?? []),
			]);
			assert.deepEqual(failed, [], "No host or plugin failed to build or reload");
			const hosts = applied.steps.find(step => step.name === "server")?.hosts;
			assert.ok(hosts?.some(host => host.kind === "reloaded" && host.report.plugins.changed.includes("plugin") && !host.report.failed.length),
				"Pi must load the changed GenUI server facet without restart");
			await newPage.open(`${origin}/?modal=pi.chrome.me/inline-media`);
			const block = `Array.from(document.querySelectorAll('[data-genui-inline-setting="preferences"] button')).find(x=>x.textContent.trim()==='Block inline media')`;
			await newPage.wait(block);
			await newPage.evaluate(`${block}.focus()`);
			await newPage.enter();
			await newPage.wait("document.body.innerText.includes('off across this Pi')");
			const { revision } = await (await ctx.get(InlineDisplay, {})).sync({}, ctx);
			assert.equal(revision, 1);
			assert.ok(await old.evaluate("window.oldGenuiPage === true"), "The pre-update page has not reloaded");
			for (const [label, action] of [
				["old upload resolver", resolveUpload], ["old project resolver", resolveProject], ["old private reopen", reopen],
				["old private issue", () => privateAPI.issue({ reviewId: review.reviewId, mode: "once" }, ctx)],
			]) await assert.rejects(action, { code: "contract_mismatch" }, label);
			const display = { revision, mode: "once-in-view" };
			await assert.rejects((await ctx.get(InlineUploads, scopes)).resolve({ kind, path: upload, display }, ctx), { code: "forbidden" });
			await assert.rejects((await ctx.get(ProjectMedia, { ...scopes, conversation })).resolve({ id, kind, display }, ctx), { code: "forbidden" });
			assert.equal((await old.evaluate(`fetch(${JSON.stringify(oldSrc)}).then(response=>response.status)`)), 200, "Already issued link can outlive display policy");
			const direct = await (await ctx.get(Files, scopes)).download({ path: image, lasts: "once" }, ctx);
			assert.ok(direct.url, "Display policy does not change authorized direct Files access");
		}, context);
		assert.deepEqual(newPage.errors, []);
		console.log("Old upload, project and private GenUI contracts fail closed before reload; Files rights and existing links do not change.");
		await old.reload();
		await old.wait("!window.oldGenuiPage && !document.querySelector('figure[data-genui-media] :is(img,video)') && document.body.innerText.includes('off for you')");
		// Restore only the synthetic test reader so the original project regressions still test real displayed files.
		const change = `Array.from(document.querySelectorAll('[data-genui-inline-setting="preferences"] button')).find(x=>x.textContent.trim()==='Change inline display')`;
		await newPage.evaluate(`${change}.focus()`); await newPage.enter();
		await newPage.click('[data-inline-display-action="allow"]');
		await newPage.wait("document.body.innerText.includes('On for you across this Pi until')");
		await client.root(async ctx => {
			const scopes = { workspace, machine };
			const { revision } = await (await ctx.get(InlineDisplay, {})).sync({}, ctx);
			assert.equal(revision, 2, "Re-enabled display uses a new policy revision");
			const display = { revision, mode: "allowed" };
			assert.equal(await (await ctx.get(InlineUploads, scopes)).resolve({ kind, path: upload, display }, ctx), upload);
			assert.equal(await (await ctx.get(ProjectMedia, { ...scopes, conversation })).resolve({ id, kind, display }, ctx), image);
			assert.equal((await (await ctx.get(CurrentMediaPermissions, { workspace })).reopen({ ...query, id: privateId, display }, ctx)).file, outside);
		}, context);
		console.log("Post-reload re-enable: updated upload, project and private resolution all use the fresh display choice.");
	} finally { await newPage.close(); }
}
