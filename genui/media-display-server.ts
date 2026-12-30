import { allow, constant, deny, epochNow, type Ctx, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { defaultDisplay, InlineDisplay, type DisplayIntent } from "./media-display.ts";
import { displayPermits, PermissionStore, unavailable } from "./media-permission-store.ts";

export async function requireInlineDisplay(ctx: Ctx<PiRoamPrincipal>, display: DisplayIntent) {
	if (ctx.principal?.kind !== "person" || !ctx.principal.signIn) throw unavailable();
	const store = await ctx.get(PermissionStore, {});
	try {
		const policy = await store.readDisplay({ person: ctx.principal.person }, ctx);
		if (!displayPermits(policy, display, epochNow()) || ctx.abortSignal?.aborted) throw unavailable();
	} finally { store.release(); }
}

export function serveInlineDisplay(host: FacetHost<PiRoamPrincipal>) {
	host.serve(InlineDisplay, (_params, principal, _admission, self) => {
		if (principal.kind !== "person" || !principal.signIn) throw unavailable();
		const { person } = principal;
		const store = self.get(PermissionStore, {});
		const rows = self.liveQuery(store.displays.of, { person }, { first: 1 });
		const current = self.derive([rows], ([{ rows }]) => rows[0] ?? defaultDisplay);
		const wake = self.writable(0);
		let timer: ReturnType<typeof setTimeout> | undefined;
		const schedule = (minimum: number) => {
			clearTimeout(timer);
			const due = current.value.until;
			if (due !== null) timer = setTimeout(() => wake.set(wake.value + 1), Math.max(minimum, due - epochNow()));
		};
		self.on(current, () => schedule(1));
		self.onLive(ctx => {
			ctx.abortSignal?.addEventListener("abort", () => clearTimeout(timer), { once: true });
		});
		self.on(wake, async ({ value }, ctx) => {
			if (!value) return;
			await store.readDisplay({ person }, ctx);
			if (!ctx.abortSignal?.aborted) schedule(50);
		});
		return {
			current,
			choose: async (choice, ctx) => {
				await store.readDisplay({ person }, ctx);
				return store.chooseDisplay({ person, choice }, ctx);
			},
			sync: async (_args, ctx) => {
				const { revision } = await store.readDisplay({ person }, ctx);
				return { now: epochNow(), revision };
			},
		};
	}, { admit: (_params, principal) => constant(principal.kind === "person" && principal.signIn
		? allow({}) : deny("Inline display settings are private.")) });
}
