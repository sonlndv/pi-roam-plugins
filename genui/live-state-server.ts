import { allow, constant, deny, type AdmitSelf, type Ctx, type FacetHost, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { LiveEdit, LiveState } from "./live-state.ts";
import { LiveStore, serveLiveStore, unavailable } from "./live-state-store.ts";

const REFUSED = deny("Live collection unavailable.");
const PERMITTED = allow({});
function knownCaller(principal: PiRoamPrincipal, session: SessionId) {
	return principal.kind === "person" ? !!principal.signIn : principal.kind === "worker" && principal.session === session;
}
function canRead(ticks: readonly string[] | undefined) { return ticks?.includes("read") ?? false; }
function canEdit(ticks: readonly string[] | undefined, principal: PiRoamPrincipal) {
	return canRead(ticks) && (ticks?.includes(principal.kind === "worker" ? "configure" : "send") ?? false);
}
function admit(session: SessionId, principal: PiRoamPrincipal, self: AdmitSelf, editing: boolean) {
	if (!knownCaller(principal, session)) return constant(REFUSED);
	const access = self.get(SessionAccess, { session, callerKey: callerKey(principal) }).answer;
	return self.derive([access], ([answer]) => (editing ? canEdit(answer?.ticks, principal) : canRead(answer?.ticks)) ? PERMITTED : REFUSED);
}

export function serveLiveState(host: FacetHost<PiRoamPrincipal>) {
	serveLiveStore(host);
	host.serve(LiveState, ({ session, id }, principal, _admission, self) => {
		const access = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
		const editable = self.derive([access.answer], ([answer]) => canEdit(answer?.ticks, principal));
		const store = self.get(LiveStore, {});
		const row = self.liveQuery(store.collections.one, { session, id }, { first: 1 });
		async function snapshot(ctx: Ctx<PiRoamPrincipal>) {
			const { items: [value] } = await store.collections.one.page({ session, id }, 1, ctx);
			if (!value || access.state.value.kind !== "live" || !canRead(access.answer.value?.ticks)) throw unavailable();
			return value;
		}
		return {
			current: self.derive([row], ([page]) => page.rows[0] ?? null),
			editable,
			snapshot,
			async synchronize(ctx) {
				const value = await snapshot(ctx);
				return { snapshot: value, editable: editable.value };
			},
		};
	}, { admit: ({ session }, principal, self) => admit(session, principal, self, false) });

	host.serve(LiveEdit, ({ session }, principal, _admission, self) => {
		const access = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
		const store = self.get(LiveStore, {});
		const requireEdit = () => {
			if (access.state.value.kind !== "live" || !canEdit(access.answer.value?.ticks, principal)) throw unavailable();
		};
		// Keep calls and commits on the admitted reference's same-host call chain.
		return {
			create(value, ctx) {
				if (principal.kind !== "worker") throw unavailable();
				requireEdit();
				return store.create({ session, value }, ctx);
			},
			change(value, ctx) {
				requireEdit();
				return store.change({ session, value }, ctx);
			},
		};
	}, { admit: ({ session }, principal, self) => admit(session, principal, self, true) });
}
