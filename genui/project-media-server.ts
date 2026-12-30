import {
	allow, callerKeyOf, constant, deny, eq, forbidden, method, obj, pathBelow,
	SessionId, str, TypedPath, type Ctx, type FacetHost,
	type PiRoamPrincipal, type Static,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { callerOfPrincipal, Gives, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine, type MachineHost } from "@earendil-works/pi-roam/v1/server/environments";
import { placeAccess, placeReachNow, reachablePath } from "@earendil-works/pi-roam/v1/server/files";
import { requireInlineDisplay } from "./media-display-server.ts";
import { mediaLocation, ownAgent } from "./media-location.ts";
import { genui } from "./plugin.ts";
import { MediaKind, MediaReference, ProjectMedia, RegisterProjectMedia, validMediaPath } from "./media.ts";

const fields = {
	workspace: SessionId, conversation: ConversationKey, id: MediaReference, machine: MachineId,
	root: TypedPath, path: TypedPath, kind: MediaKind,
};
const Record = obj(fields);
const Records = genui.table("project-media-references", {
	version: 1, columns: { workspace: str<SessionId>(), conversation: str<ConversationKey>(), id: str(), machine: str<MachineId>(), root: str(), path: str(), kind: str<Static<typeof MediaKind>>() }, key: ["workspace", "id"],
});
export const ProjectMediaStore = genui.local("project-media-store", {
	version: 1, params: {}, members: {
		put: method(Record, MediaReference),
		get: method(obj({ workspace: SessionId, id: MediaReference }), Record),
		remove: method(obj({ workspace: SessionId })),
	},
});
const unavailable = () => forbidden("Project preview unavailable in this conversation.");

function below(root: string, path: string) {
	const parts = pathBelow(root, path);
	return !!parts?.length && parts.every(part => !part.startsWith("."));
}
async function checked(at: MachineHost, root: string, path: string, kind: Static<typeof MediaKind>, ctx: Ctx) {
	if (!validMediaPath(path, kind) || !below(root, path)) throw unavailable();
	const [folder, actual] = await Promise.all([at.env.canonicalPath(root, ctx), at.env.canonicalPath(path, ctx)]);
	if (!folder.ok || !actual.ok || folder.value !== root || at.home === root || pathBelow(root, at.home)?.length ||
		actual.value !== path || at.hidden.some(hidden => pathBelow(hidden, path) !== undefined)) throw unavailable();
	const entry = await at.env.fileInfo(path, ctx);
	if (!entry.ok || entry.value.kind !== "file") throw unavailable();
	return path;
}

export function serveProjectMedia(host: FacetHost<PiRoamPrincipal>) {
	host.serve(ProjectMediaStore, (_params, self) => {
		const records = self.table(Records);
		return {
			put: (entry, ctx) => self.tx(async tx => {
				const previous = await tx.get(records, { workspace: entry.workspace, id: entry.id });
				if (previous) {
					if (previous.path !== entry.path || previous.machine !== entry.machine || previous.root !== entry.root ||
						previous.kind !== entry.kind || previous.conversation !== entry.conversation) throw unavailable();
				} else tx.put(records, entry);
				return entry.id;
			}, ctx),
			get: (key, ctx) => self.tx(async tx => {
				const entry = await tx.get(records, key);
				if (!entry) throw unavailable();
				return entry;
			}, ctx),
			remove: ({ workspace }, ctx) => self.tx(async tx => {
				tx.deleteWhere(records, row => eq(row.workspace, workspace));
				return null;
			}, ctx),
		};
	});

	host.serve(RegisterProjectMedia, ({ workspace }, principal, _admission, self) => {
		const things = self.get(Things, {});
		const connections = self.registry(MachineConnections);
		const records = self.get(ProjectMediaStore, {});
		return { async register({ conversation, cwd, path, id, kind }, ctx) {
			const { machine, folder: root } = await mediaLocation({ workspace, conversation }, principal, ctx);
			if (cwd !== root) throw unavailable();
			const at = await reachMachine(things, connections.value, workspace, machine, ctx);
			if (!at) throw unavailable();
			await checked(at, root, path, kind, ctx);
			return records.put({ workspace, conversation, machine, root, path, id, kind }, ctx);
		} };
	}, { admit: ({ workspace }, principal) => constant(
		principal.kind === "worker" && principal.session === workspace ? allow({}) : deny("Project preview registration is for this session’s worker."),
	) });
	host.serve(ProjectMedia, ({ workspace, conversation, machine }, principal, _admission, self) => {
		const things = self.get(Things, {});
		const connections = self.registry(MachineConnections);
		const records = self.get(ProjectMediaStore, {});
		return { async resolve({ id, kind, display }, ctx) {
			await requireInlineDisplay(ctx, display);
			const scope = { workspace, conversation };
			const chosen = await mediaLocation(scope, principal, ctx);
			const entry = await records.get({ workspace, id }, ctx);
			if (entry.conversation !== conversation || entry.machine !== machine || chosen.machine !== machine ||
				entry.root !== chosen.folder || entry.kind !== kind) throw unavailable();
			const at = await reachMachine(things, connections.value, workspace, machine, ctx);
			const access = await placeReachNow(things, { workspace, machine }, callerOfPrincipal(principal), ctx);
			if (!at || access.kind === "none") throw unavailable();
			await checked(at, entry.root, entry.path, kind, ctx);
			const path = await reachablePath(at, access, workspace, entry.path, ctx);
			if (path !== entry.path) throw unavailable();
			await requireInlineDisplay(ctx, display);
			return path;
		} };
	}, { admit: (params, principal, self) => {
		const caller = callerOfPrincipal(principal);
		if (caller.kind !== "person") return constant(deny("Project previews are for people."));
		const given = self.get(Gives, { workspace: params.workspace, callerKey: callerKeyOf(caller) }).answers;
		return self.derive([placeAccess(params, caller, self), given], ([access, answers]) =>
			access.kind !== "none" && Object.values(answers).some(row => ownAgent(row) && row.ticks.includes("read"))
				? allow({}) : deny("Project preview unavailable."));
	} });
}
