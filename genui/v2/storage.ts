import { int, method, nullable, obj, PersonId, Server, str } from "@earendil-works/pi-roam/v1";
import { genui } from "../plugin.ts";

export const StateKey = str({ min: 1, max: 512 });
export const StateValue = str({ min: 1, max: 131072 });
export const Revision = int({ min: 0, max: Number.MAX_SAFE_INTEGER });

// Only a card identifier or the personal view library is addressable. Ownership
// comes entirely from admission, never from a parameter or a method argument.
export const PrivateState = genui.remote("private-state", {
	version: 1,
	params: { key: StateKey },
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: { current: obj({ person: PersonId, revision: Revision, value: nullable(StateValue) }) },
	methods: { save: method(obj({ revision: Revision, value: StateValue }), Revision) },
});
