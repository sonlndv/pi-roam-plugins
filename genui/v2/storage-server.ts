import {
	allow,
	and,
	constant,
	deny,
	eq,
	type FacetHost,
	int,
	invalid,
	method,
	obj,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	str,
} from "@earendil-works/pi-roam/v1";
import { genui } from "../plugin.ts";
import { PrivateState, Revision, StateKey, StateValue } from "./storage.ts";

const Records = genui.table("private-state", {
	version: 1,
	columns: { person: PersonId, key: str(), revision: int(), value: str() },
	key: ["person", "key"],
});
const Address = { person: PersonId, key: StateKey };
const RecordFields = { revision: Revision, value: StateValue };
const Store = genui.local("private-store", {
	version: 1,
	params: {},
	members: {
		records: queries(obj(RecordFields), { one: obj(Address) }),
		save: method(obj({ ...Address, ...RecordFields }), Revision),
	},
});

export function servePrivateState(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(Store, (_params, self) => {
		const records = self.table(Records);
		return {
			records: self.queries(
				records,
				{
					reads: ["revision", "value"],
					map: ({ revision, value }) => ({ revision, value }),
				},
				{
					one: ({ person, key }: { person: PersonId; key: string }) =>
						query(Records).where((row) => and(eq(row.person, person), eq(row.key, key))),
				},
			),
			save: (next, ctx) =>
				self.tx(async (tx) => {
					try {
						JSON.parse(next.value);
					} catch {
						throw invalid("args", "Expected JSON for private state");
					}
					// Zero means conflict. Recognize an already-applied save after a lost response.
					const old = await tx.get(records, { person: next.person, key: next.key });
					if (old?.value === next.value) return old.revision;
					if ((old?.revision ?? 0) !== next.revision || next.revision >= Number.MAX_SAFE_INTEGER) return 0;
					const revision = next.revision + 1;
					tx.put(records, { ...next, revision });
					return revision;
				}, ctx),
		};
	});
	host.serve(
		PrivateState,
		({ key }, _principal, { person }, self) => {
			const store = self.get(Store, {});
			const record = self.liveQuery(store.records.one, { person, key }, { first: 1 });
			return {
				current: self.derive([record], ([{ rows }]) => ({
					person,
					revision: rows[0]?.revision ?? 0,
					value: rows[0]?.value ?? null,
				})),
				save: ({ revision, value }, ctx) => store.save({ person, key, revision, value }, ctx),
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "person"
						? allow({ person: principal.person })
						: deny("Private state requires a person"),
				),
		},
	);
}
