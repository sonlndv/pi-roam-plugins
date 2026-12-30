import {
	allow, callerKeyOf, constant, deny, epochNow, uuidv7,
	type Ctx, type FacetHost, type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, Gives } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections } from "@earendil-works/pi-roam/v1/server/environments";
import type { DisplayIntent } from "./media-display.ts";
import { withPreviewAccess, type PreviewAccess } from "./media-permission-access.ts";
import { mediaLocation, ownAgent } from "./media-location.ts";
import {
	MediaPermissions, RegisterMediaRequest, type MediaEnd, type MediaGrant, type MediaInspection, type MediaQuery, type MediaReview,
} from "./media-permissions.ts";
import { canReview, covers, displayPermits, PermissionStore, servePermissionStore, unavailable, type Choice } from "./media-permission-store.ts";

type Context = Ctx<PiRoamPrincipal>;
type Draft = MediaReview & { target: MediaQuery; version: number; signIn: string; expires: number; stamp: string };
const REVIEW_MS = 5 * 60_000;

function selection(file: string, grant?: MediaGrant, folder?: string) {
	return { file, folder: folder ?? (grant?.scope === "folder" ? grant.path : undefined) };
}

function covering(grants: MediaGrant[], target: MediaQuery, file: string, folder?: string) {
	return grants.find(g => covers(g, target, file) && (!folder || (g.scope === "folder" && g.path === folder)));
}

function choose(draft: Draft, mode: "once" | "session" | "reuse", end?: MediaEnd): Choice {
	const { expires, covered, file, folder } = draft;
	if (mode === "session" && end) return { mode, expires, end, file, scope: folder ? "folder" : "file", path: folder ?? file };
	if (mode === "reuse" && !end && covered) return { mode, expires, file, grantId: covered.id };
	if (mode === "once" && !end && !folder) return { mode, expires };
	throw unavailable();
}

async function safe<T>(run: () => Promise<T>) {
	try { return await run(); } catch { throw unavailable(); }
}

export function serveMediaPermissions(host: FacetHost<PiRoamPrincipal>) {
	servePermissionStore(host);
	host.serve(RegisterMediaRequest, ({ workspace }, principal, _admission, self) => {
		const store = self.get(PermissionStore, {});
		return { async register(request, ctx) {
			const { machine } = await mediaLocation({ workspace, conversation: request.conversation }, principal, ctx);
			return store.register({ workspace, target: { ...request, machine } }, ctx);
		} };
	}, { admit: ({ workspace }, principal) => constant(
		principal.kind === "worker" && principal.session === workspace ? allow({}) : deny("Only the session worker can request a preview."),
	) });

	host.serve(MediaPermissions, ({ workspace }, principal, _admission, self) => {
		if (principal.kind !== "person") throw unavailable();
		const reader = { workspace, person: principal.person };
		const store = self.get(PermissionStore, {});
		const connections = self.registry(MachineConnections);
		const drafts = new Map<string, Draft>();
		const policies = self.liveQuery(store.policies.of, reader, { first: 1 });
		const current = self.derive([policies], ([{ rows }]) => ({
			revision: rows[0]?.revision ?? 0,
			grants: (rows[0]?.grants ?? []).filter(g => g.until === null || g.until > epochNow()),
		}));
		const wake = self.writable(0);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = (minimum: number) => {
			clearTimeout(timer);
			const due = policies.value.rows[0]?.grants.reduce((first, g) => Math.min(first, g.until ?? Infinity), Infinity);
			if (due !== undefined && Number.isFinite(due))
				timer = setTimeout(() => wake.set(wake.value + 1), Math.max(minimum, due - epochNow()));
		};
		self.on(policies, () => schedule(1));
		self.onLive(async ctx => {
			ctx.abortSignal?.addEventListener("abort", () => {
				clearTimeout(timer);
				drafts.clear();
			}, { once: true });
		});
		self.on(wake, async ({ value }, ctx) => {
			if (!value) return;
			await store.end({ reader }, ctx);
			// A clock correction can leave the row unchanged. Don't wait for another write or spin on a 1 ms gap.
			if (!ctx.abortSignal?.aborted) schedule(50);
		});

		const scoped = <T>(target: MediaQuery, ctx: Context, run: (access: PreviewAccess) => Promise<T>) =>
			safe(() => withPreviewAccess(workspace, target, connections.value, ctx, run));
		const verify = async (target: MediaQuery, version: number, { working }: PreviewAccess) => {
			const latest = await store.inspect({ reader, target }, working);
			if (latest.decision.version !== version) throw unavailable();
			return latest;
		};
		const requireDisplay = async (display: DisplayIntent, ctx: PreviewAccess["working"]) => {
			if (!principal.signIn) throw unavailable();
			const policy = await store.readDisplay({ person: reader.person }, ctx);
			if (!displayPermits(policy, display, epochNow()) || ctx.abortSignal?.aborted) throw unavailable();
		};
		const deliver = async (target: MediaQuery, file: string, decision: MediaInspection, access: PreviewAccess, stamp: string, display: DisplayIntent) => {
			const { grant, version } = decision;
			await verify(target, version, access);
			await requireDisplay(display, access.working);
			const { url } = await access.files.download({ path: file, lasts: target.kind === "image" ? "once" : "hour" }, access.working);
			if (await access.check(selection(file, grant)) !== stamp) throw unavailable();
			await verify(target, version, access);
			await requireDisplay(display, access.working);
			return { url, version, file, ...(grant && { grant }) };
		};
		return {
			current,
			sync: async (_args, ctx) => {
				if (ctx.principal?.kind !== "person" || !ctx.principal.signIn) throw unavailable();
				return { now: epochNow(), revision: current.value.revision };
			},
			readFolders: (target, ctx) => scoped(target, ctx, async access => {
				const { decision } = await store.inspect({ reader, target }, access.working);
				if (!canReview(decision)) throw unavailable();
				const folders = await access.readFolders();
				await verify(target, decision.version, access);
				return folders;
			}),
			inspect: (target, ctx) => scoped(target, ctx, async access => {
				const { decision } = await store.inspect({ reader, target }, access.working);
				if (decision.file) {
					await access.check(selection(decision.file, decision.grant));
					await verify(target, decision.version, access);
				}
				return decision;
			}),
			prepare: ({ version, file, folder, ...target }, ctx) => scoped(target, ctx, async access => {
				const { decision, grants } = await verify(target, version, access);
				if (!canReview(decision) || ctx.principal?.kind !== "person" || !ctx.principal.signIn) throw unavailable();
				const covered = covering(grants, target, file, folder);
				const stamp = await access.check(selection(file, covered, folder));
				const latest = await verify(target, version, access);
				access.working.abortSignal?.throwIfAborted();
				if (covering(latest.grants, target, file, folder)?.id !== covered?.id) throw unavailable();
				const review = { reviewId: uuidv7(), file, ...(folder && { folder }), ...(covered && { covered }) };
				const now = epochNow();
				for (const [id, draft] of drafts) if (draft.expires <= now || drafts.size >= 32) drafts.delete(id);
				drafts.set(review.reviewId, { ...review, signIn: ctx.principal.signIn, expires: now + REVIEW_MS, target, version, stamp });
				return review;
			}),
			issue: async ({ reviewId, mode, end, display }, ctx) => {
				await requireDisplay(display, ctx);
				const draft = drafts.get(reviewId);
				if (!draft || ctx.principal?.kind !== "person" || ctx.principal.signIn !== draft.signIn || draft.expires <= epochNow()) throw unavailable();
				drafts.delete(reviewId);
				const { target, version, file, folder, stamp, covered } = draft;
				const choice = choose(draft, mode, end);
				return scoped(target, ctx, async access => {
					if (await access.check(selection(file, covered, folder)) !== stamp) throw unavailable();
					const decision = await store.decide({ reader, target, version, choice, display }, access.working);
					return deliver(target, file, decision, access, stamp, display);
				});
			},
			deny: ({ version, ...target }, ctx) => scoped(target, ctx, async access => {
				await store.decide({ reader, target, version, choice: { mode: "deny" } }, access.working);
				return null;
			}),
			revoke: ({ grantId }, ctx) => store.end({ reader, revoke: grantId }, ctx),
			reopen: ({ display, ...target }, ctx) => scoped(target, ctx, async access => {
				await requireDisplay(display, access.working);
				const { decision } = await store.inspect({ reader, target }, access.working);
				const { status, file, grant } = decision;
				if (status !== "active" || !file || !grant || !covers(grant, target, file)) throw unavailable();
				const stamp = await access.check(selection(file, grant));
				return deliver(target, file, decision, access, stamp, display);
			}),
		};
	}, { linger: REVIEW_MS, admit: ({ workspace }, principal, self) => {
		if (principal.kind !== "person") return constant(deny("Media previews are private to each reader."));
		const given = self.get(Gives, { workspace, callerKey: callerKeyOf(callerOfPrincipal(principal)) }).answers;
		return self.derive([given], ([answers]) => Object.values(answers).some(row => ownAgent(row) && row.ticks.includes("read"))
			? allow({}) : deny("Media preview unavailable."));
	} });
}
