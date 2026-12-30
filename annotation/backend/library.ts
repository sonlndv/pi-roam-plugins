import {
	and,
	arr,
	eq,
	type FacetHost,
	int,
	json,
	method,
	obj,
	oneOf,
	PersonId,
	type PiRoamPrincipal,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, WorkerRuntime } from "@earendil-works/pi-roam/v1/worker";
import { short } from "../citation.ts";
import { Library, type Summary, summary, turnSchema, uid } from "../contract.ts";
import { beginTurn, finishTurn } from "../history.ts";
import { self } from "../plugin.ts";

const scope = { person: PersonId, conversation: ConversationKey };
const key = { ...scope, id: uid };
const turns = arr(turnSchema);
const Rows = self.table("history", {
	version: 1,
	columns: {
		person: PersonId,
		conversation: str<ConversationKey>(),
		id: str(),
		title: str(),
		updated: int(),
		turns: json(turns, { version: 1 }),
	},
	key: ["person", "conversation", "id"],
});
export const Records = self.local("records", {
	version: 1,
	params: {},
	members: {
		list: method(obj(scope), arr(summary)),
		read: method(obj(key), turns),
		start: method(obj({ ...key, expected: int(), turn: turnSchema }), turns),
		finish: method(obj({ ...key, turn: uid, answer: str() }), oneOf("saved", "stale")),
		remove: method(obj({ ...key, expected: int() }), oneOf("deleted", "stale")),
	},
});
export function serveLibrary(host: FacetHost<PiRoamPrincipal>) {
	host.serve(Records, (_, object) => {
		const rows = object.table(Rows);
		return {
			list: ({ person, conversation }, ctx) =>
				object.tx(async (tx) => {
					const result: Summary[] = [];
					for await (const { id, title, updated, turns } of tx.rows(
						rows,
						query(Rows)
							.where((row) => and(eq(row.person, person), eq(row.conversation, conversation)))
							.orderBy((row) => row.id),
					)) {
						const last = turns.at(-1);
						result.push({ id, title, updated, preview: short(last?.answer ?? last?.question ?? "") });
					}
					return result.sort((a, b) => b.updated - a.updated);
				}, ctx),
			read: (key, ctx) => object.tx(async (tx) => (await tx.get(rows, key))?.turns ?? [], ctx),
			start: ({ expected, turn, ...key }, ctx) =>
				object.tx(async (tx) => {
					const row = await tx.get(rows, key);
					const next = beginTurn(row?.turns ?? [], expected, turn);
					if (!next) return [];
					tx.put(rows, { ...key, title: row?.title ?? short(turn.question), updated: Date.now(), turns: next });
					return next;
				}, ctx),
			finish: ({ turn, answer, ...key }, ctx) =>
				object.tx(async (tx) => {
					const row = await tx.get(rows, key);
					const next = finishTurn(row?.turns ?? [], turn, answer);
					if (!next) return "stale" as const;
					tx.update(rows, key, { turns: next, updated: Date.now() });
					return "saved" as const;
				}, ctx),
			remove: ({ expected, ...key }, ctx) =>
				object.tx(async (tx) => {
					const row = await tx.get(rows, key);
					if (!row || row.turns.length !== expected) return "stale" as const;
					tx.delete(rows, key);
					return "deleted" as const;
				}, ctx),
		};
	});
	host.serve(
		Library,
		({ session, conversation }, principal, _admitted, object) => {
			const runtime = object.registry(WorkerRuntime);
			const owner = () => {
				if (principal.kind !== "person" || runtime.value.session !== session) throw Error("Side chat unavailable");
				return { person: principal.person, conversation };
			};
			return {
				list: async (_, ctx) => (await ctx.get(Records, {})).list(owner(), ctx),
				read: async ({ id }, ctx) => (await ctx.get(Records, {})).read({ ...owner(), id }, ctx),
				remove: async ({ id, expected }, ctx) =>
					(await ctx.get(Records, {})).remove({ ...owner(), id, expected }, ctx),
			};
		},
		{ admit: admitBySessionAccess(Library) },
	);
}
