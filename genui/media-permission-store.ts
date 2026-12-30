import {
	and, arr, epochNow, eq, forbidden, inArray, int, json, lit, method, obj, oneOf, opt, pathBelow, PersonId, queries, query,
	SessionId, str, TypedPath, union, uuidv7, type Context, type FacetHost, type PiRoamPrincipal, type Static, type Tx,
} from "@earendil-works/pi-roam/v1";
import { People, PersonsRemoved, Things } from "@earendil-works/pi-roam/v1/server";
import { defaultDisplay, DisplayChoice, DisplayIntent, DisplayPolicy } from "./media-display.ts";
import { MediaEnd, MediaGrant, MediaInspection, MediaQuery } from "./media-permissions.ts";
import { MediaReference } from "./media.ts";
import { genui } from "./plugin.ts";

const reader = { workspace: SessionId, person: PersonId };
const Reader = obj(reader);
type Reader = Static<typeof Reader>;
const Grants = arr(MediaGrant);
const Requests = genui.table("media-requests", {
	version: 1, columns: { workspace: SessionId, id: str(), target: json(MediaQuery, { version: 1 }) }, key: ["workspace", "id"],
});
const Policies = genui.table("media-policies", {
	version: 1, columns: { ...reader, revision: int(), grants: json(Grants, { version: 1 }) }, key: ["workspace", "person"],
});
// Display policy and a private preview claim share one transaction owner.
const Displays = genui.table("media-displays", {
	version: 1, columns: { person: PersonId, policy: json(DisplayPolicy, { version: 1 }) }, key: ["person"],
});
const Decisions = genui.table("media-decisions", {
	version: 1, columns: { ...reader, id: str(), decision: json(MediaInspection, { version: 1 }) }, key: ["workspace", "person", "id"],
});
const Choice = union([
	obj({ mode: lit("deny") }),
	obj({ mode: lit("once"), expires: int() }),
	obj({ mode: lit("session"), expires: int(), end: MediaEnd, file: TypedPath, scope: oneOf("file", "folder"), path: TypedPath }),
	obj({ mode: lit("reuse"), expires: int(), grantId: MediaReference, file: TypedPath }),
]);
export type Choice = Static<typeof Choice>;
export const PermissionStore = genui.local("media-permission-store", {
	version: 1, params: {}, members: {
		register: method(obj({ workspace: SessionId, target: MediaQuery }), MediaReference),
		displays: queries(DisplayPolicy, { of: obj({ person: PersonId }) }),
		readDisplay: method(obj({ person: PersonId }), DisplayPolicy),
		chooseDisplay: method(obj({ person: PersonId, choice: DisplayChoice }), DisplayPolicy),
		policies: queries(obj({ revision: int(), grants: Grants }), { of: Reader }),
		inspect: method(obj({ reader: Reader, target: MediaQuery }), obj({ decision: MediaInspection, grants: Grants })),
		decide: method(obj({ reader: Reader, target: MediaQuery, version: int(), choice: Choice, display: opt(DisplayIntent) }), MediaInspection),
		end: method(obj({ reader: Reader, revoke: opt(MediaReference) })),
		remove: method(obj({ workspace: SessionId })),
	},
});
export const unavailable = () => forbidden("Media preview unavailable.");
const minutes: Record<Exclude<MediaEnd, "takeBack">, number> = { minutes: 15, hour: 60, hours: 240, day: 1440, week: 10080 };
const expiredDisplay = (policy: DisplayPolicy, now: number) => policy.until !== null && policy.until <= now;
export function displayPermits(policy: DisplayPolicy, intent: DisplayIntent, now: number) {
	return policy.revision === intent.revision && !expiredDisplay(policy, now) &&
		policy.mode === (intent.mode === "allowed" ? "allowed" : "ask");
}
export function covers(grant: MediaGrant, target: MediaQuery, file: string) {
	return grant.machine === target.machine && (grant.scope === "file" ? file === grant.path : !!pathBelow(grant.path, file)?.length);
}
export function canReview({ status }: MediaInspection) {
	return status === "pending" || status === "expired" || status === "revoked";
}

export function servePermissionStore(host: FacetHost<PiRoamPrincipal>) {
	host.serve(PermissionStore, (_params, self) => {
		const requests = self.table(Requests);
		const policies = self.table(Policies);
		const decisions = self.table(Decisions);
		const displays = self.table(Displays);
		const people = self.get(People, {});
		const things = self.get(Things, {});
		// Chord forbids calls inside tx. Queue the owner check with row creation and cleanup so a late
		// write either precedes its cleanup or sees the owner is gone. File I/O stays outside this queue.
		type Owner = { person: PersonId } | { workspace: SessionId };
		let tail = Promise.resolve();
		function write<T>(owner: Owner | "cleanup", ctx: Context, run: (tx: Tx) => T | Promise<T>) {
			const next = tail.then(async () => {
				if (owner !== "cleanup") {
					const present = "person" in owner
						? (await people.named(owner, ctx)) !== null
						: (await things.archivedOf({ workspaces: [owner.workspace] }, ctx)).length === 1;
					if (!present) throw unavailable();
				}
				return self.tx(run, ctx);
			});
			tail = next.then(() => undefined, () => undefined);
			return next;
		}
		self.contribute(PersonsRemoved, async (persons, ctx) => {
			await write("cleanup", ctx, tx => {
				tx.deleteWhere(policies, row => inArray(row.person, persons));
				tx.deleteWhere(decisions, row => inArray(row.person, persons));
				tx.deleteWhere(displays, row => inArray(row.person, persons));
			});
		});
		const displayOf = async (tx: Tx, person: PersonId) => (await tx.get(displays, { person }))?.policy ?? defaultDisplay;
		const policyOf = async (tx: Tx, reader: Reader) => (await tx.get(policies, reader)) ?? { ...reader, revision: 0, grants: [] };
		const inspect = async (tx: Tx, reader: Reader, target: MediaQuery) => {
			const { id } = target;
			const recorded = (await tx.get(requests, { workspace: reader.workspace, id }))?.target;
			if (!recorded || recorded.machine !== target.machine || recorded.kind !== target.kind || recorded.conversation !== target.conversation)
				throw unavailable();
			const previous = (await tx.get(decisions, { ...reader, id }))?.decision;
			const policy = await policyOf(tx, reader);
			const now = epochNow();
			const grants = policy.grants.filter(g => g.until === null || g.until > now);
			let decision: MediaInspection = previous ?? { status: "pending", version: 0 };
			if (previous?.grant && !grants.some(g => g.id === previous.grant?.id))
				decision = { status: "expired", version: previous.version + 1 };
			return { decision, grants, policy };
		};
		return {
			displays: self.queries(displays, { map: ({ policy }) => policy }, {
				of: ({ person }) => query(Displays).where(row => eq(row.person, person)),
			}),
			readDisplay: async ({ person }, ctx) => {
				const seen = await self.tx(tx => displayOf(tx, person), ctx);
				if (!expiredDisplay(seen, epochNow())) return seen;
				return write({ person }, ctx, async tx => {
					const old = await displayOf(tx, person);
					if (!expiredDisplay(old, epochNow())) return old;
					const policy: DisplayPolicy = { revision: old.revision + 1, mode: "ask", until: null };
					tx.check(() => { ctx.abortSignal?.throwIfAborted(); });
					tx.put(displays, { person, policy });
					return policy;
				});
			},
			chooseDisplay: ({ person, choice }, ctx) => write({ person }, ctx, async tx => {
				const old = await displayOf(tx, person);
				if (choice.expectedRevision !== old.revision || expiredDisplay(old, epochNow()) || old.revision >= Number.MAX_SAFE_INTEGER - 1)
					throw unavailable();
				const until = choice.mode === "allowed" && choice.end !== "takeBack" ? epochNow() + minutes[choice.end] * 60_000 : null;
				const policy = { revision: old.revision + 1, mode: choice.mode, until };
				tx.check(() => {
					const now = epochNow();
					if (ctx.abortSignal?.aborted || expiredDisplay(old, now) || expiredDisplay(policy, now)) throw unavailable();
				});
				tx.put(displays, { person, policy });
				return policy;
			}),
			register: ({ workspace, target }, ctx) => write({ workspace }, ctx, async tx => {
				const id = target.id;
				const old = (await tx.get(requests, { workspace, id }))?.target;
				if (old && (old.conversation !== target.conversation || old.machine !== target.machine || old.kind !== target.kind))
					throw unavailable();
				if (!old) tx.put(requests, { workspace, id, target });
				return id;
			}),
			policies: self.queries(policies, { map: ({ revision, grants }) => ({ revision, grants }) }, {
				of: ({ workspace, person }: Reader) => query(Policies).where(row => and(eq(row.workspace, workspace), eq(row.person, person))),
			}),
			inspect: ({ reader, target }, ctx) => self.tx(async tx => {
				const { decision, grants } = await inspect(tx, reader, target);
				return { decision, grants };
			}, ctx),
			decide: ({ reader, target, version, choice, display }, ctx) => write({ person: reader.person }, ctx, async tx => {
				const displayPolicy = choice.mode === "deny" ? undefined : await displayOf(tx, reader.person);
				const acceptsDisplay = (now: number) => !displayPolicy || (!!display && displayPermits(displayPolicy, display, now));
				if (!acceptsDisplay(epochNow())) throw unavailable();
				const { decision: previous, grants, policy } = await inspect(tx, reader, target);
				if (version !== previous.version || !canReview(previous)) throw unavailable();
				let decision: MediaInspection;
				if (choice.mode === "reuse" || choice.mode === "session") {
					let grant: MediaGrant;
					if (choice.mode === "reuse") {
						const approved = grants.find(g => g.id === choice.grantId);
						if (!approved) throw unavailable();
						grant = approved;
					} else {
						const until = choice.end === "takeBack" ? null : epochNow() + minutes[choice.end] * 60_000;
						grant = { id: uuidv7(), machine: target.machine, scope: choice.scope, path: choice.path, until };
						grants.push(grant);
					}
					if (!covers(grant, target, choice.file)) throw unavailable();
					decision = { status: "active", version: version + 1, grant, file: choice.file };
				} else decision = { status: choice.mode === "once" ? "used" : "denied", version: version + 1 };
				// Time can pass during the machine checks or while this write waits for the commit step.
				tx.check(() => {
					const now = epochNow();
					if (ctx.abortSignal?.aborted || !acceptsDisplay(now) || (choice.mode !== "deny" && now >= choice.expires) ||
						(decision.grant?.until != null && now >= decision.grant.until)) throw unavailable();
				});
				tx.put(decisions, { ...reader, id: target.id, decision });
				tx.put(policies, { ...reader, revision: policy.revision + 1, grants });
				return decision;
			}),
			end: ({ reader, revoke }, ctx) => self.tx(async tx => {
				const policy = await policyOf(tx, reader);
				const now = epochNow();
				const grants = policy.grants.filter(g => g.id !== revoke && (g.until === null || g.until > now));
				if (grants.length === policy.grants.length) return null;
				const bound = query(Decisions).where(row => and(eq(row.workspace, reader.workspace), eq(row.person, reader.person)));
				for await (const { id, decision } of tx.rows(decisions, bound)) {
					const grant = decision.grant;
					if (!grant || grants.some(g => g.id === grant.id)) continue;
					const status = grant.until !== null && grant.until <= now ? "expired" : "revoked";
					tx.put(decisions, { ...reader, id, decision: { status, version: decision.version + 1 } });
				}
				tx.put(policies, { ...reader, revision: policy.revision + 1, grants });
				return null;
			}, ctx),
			remove: ({ workspace }, ctx) => write("cleanup", ctx, tx => {
				tx.deleteWhere(requests, row => eq(row.workspace, workspace));
				tx.deleteWhere(policies, row => eq(row.workspace, workspace));
				tx.deleteWhere(decisions, row => eq(row.workspace, workspace));
				return null;
			}),
		};
	});
}
