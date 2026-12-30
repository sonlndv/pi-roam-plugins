import {
	callerKeyOf, forbidden, idOf, until, withAbortSignal, withTicks,
	type Ctx, type PiRoamPrincipal, type SessionId, type ThingId,
} from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, Gives } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";

const unavailable = () => forbidden("Preview unavailable in this conversation.");
export const ownAgent = (row: { kind: string; depth: number }) => row.kind === AgentKind.name && row.depth === 0;

type Scope = { workspace: SessionId; conversation: ConversationKey };
export async function mediaLocation(scope: Scope, principal: PiRoamPrincipal, ctx: Ctx<PiRoamPrincipal>, hold?: AbortController) {
	const caller = callerOfPrincipal(principal);
	const ref = await ctx.get(Gives, { workspace: scope.workspace, callerKey: callerKeyOf(caller) });
	const entry = Object.entries(ref.answers.value).find(([, row]) => ownAgent(row));
	const thing = entry && idOf(AgentKind, { thing: entry[0] as ThingId, ...entry[1] });
	if (!thing || !entry?.[1].ticks.includes("read")) throw unavailable();
	const a = await ctx.get(AgentKind.contract, { workspace: scope.workspace, thing });
	if (!withTicks(a, "read")) throw unavailable();
	const live = hold ? withAbortSignal(hold.signal, ctx) : ctx;
	const main = await until(a.main, value => value !== null, live);
	const settings = await a.settings.watch(live);
	const conversations = scope.conversation !== main ? await a.conversations.watch(live) : undefined;
	const selected = () => {
		if (a.main.value !== main || !withTicks(a, "read") ||
			(conversations && !a.conversations.value.rows.some(row => row.conversation === scope.conversation))) return;
		const rows = a.settings.value.rows;
		const own = rows.find(row => row.conversation === scope.conversation)?.location;
		const inherited = rows.find(row => row.conversation === main)?.location;
		return own === undefined ? (inherited === undefined ? a.location.value : inherited) : own;
	};
	try {
		const chosen = selected();
		if (!chosen) throw unavailable();
		if (principal.kind === "worker" && !ref.answers.value[chosen.machine]?.ticks.includes("work")) throw unavailable();
		if (hold) {
			const verify = async ({ kind }: { kind: string }) => {
				try {
					const now = kind === "value" && selected();
					if (!now || now.machine !== chosen.machine || now.folder !== chosen.folder) hold.abort();
				} catch { hold.abort(); }
			};
			settings.start(verify);
			conversations?.start(verify);
			(await a.main.watch(live)).start(verify);
			(await a.location.watch(live)).start(verify);
			await verify({ kind: "value" });
			live.abortSignal?.throwIfAborted();
		}
		return chosen;
	} finally {
		if (!hold) {
			await conversations?.stop();
			await settings.stop();
		}
	}
}
