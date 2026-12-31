import {
	BACKGROUND_CONTEXT, checkValue, FolderPath, pathBelow, pathParts, withAbortSignal,
	type Context, type Ctx, type PiRoamPrincipal, type Reference, type SessionId,
} from "@earendil-works/pi-roam/v1";
import { Files, type FilesReach } from "@earendil-works/pi-roam/v1/files";
import { abortWhenLost, callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import { reachMachine, type MachineHost, type MachineKeep } from "@earendil-works/pi-roam/v1/server/environments";
import { placeReachNow, reachablePath, sameFolders } from "@earendil-works/pi-roam/v1/server/files";
import { validMediaPath } from "./media.ts";
import { mediaLocation } from "./media-location.ts";
import { unavailable } from "./media-permission-store.ts";
import type { MediaQuery } from "./media-permissions.ts";

type Selection = { file: string; folder?: string };
export type PreviewAccess = {
	working: Context;
	files: Reference<typeof Files>;
	readFolders(): Promise<string[]>;
	check(selection: Selection): Promise<string>;
};

export function visibleMediaPath(at: MachineHost, path: string) {
	const parts = pathParts(path);
	return parts && parts.names.length > 0 && !checkValue(FolderPath, path) &&
		parts.names.every(name => !name.startsWith(".") && !/[\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name)) &&
		!at.hidden.some(hidden => pathBelow(hidden, path) !== undefined) && pathBelow(at.uploads, path) === undefined;
}

function sameReach(before: FilesReach, after: FilesReach) {
	if (before.kind === "use" || after.kind === "use") return before.kind === after.kind;
	return sameFolders(before.folders, after.folders);
}

// Keep a single placement and Files reach through the machine work, the decision commit and delivery.
export async function withPreviewAccess<T>(
	workspace: SessionId, target: MediaQuery, keep: MachineKeep, ctx: Ctx<PiRoamPrincipal>, run: (access: PreviewAccess) => Promise<T>,
) {
	const principal = ctx.principal;
	if (principal?.kind !== "person" || !principal.signIn) throw unavailable();
	const lost = new AbortController();
	const working = withAbortSignal(lost.signal, ctx);
	try {
		const { machine, conversation, kind } = target;
		const location = await mediaLocation({ workspace, conversation }, principal, ctx, lost);
		if (location.machine !== machine) throw unavailable();
		const files = await ctx.get(Files, { workspace, machine });
		abortWhenLost(files, "read", lost, working);
		const watch = await files.access.watch(working);
		const reach = watch.value;
		watch.start(async change => {
			if (change.kind !== "value" || !sameReach(reach, change.value)) lost.abort();
		});
		const verify = () => {
			working.abortSignal?.throwIfAborted();
			if (!sameReach(reach, files.access.value)) throw unavailable();
		};
		const readFolders = async () => {
			if (reach.kind === "use") return [];
			const things = await ctx.get(Things, {});
			const at = await reachMachine(things, keep, workspace, machine, working);
			if (!at) throw unavailable();
			// Files.access may append an uploads folder. Picker starts come from the place, not grant eligibility.
			const place = await placeReachNow(things, { workspace, machine }, callerOfPrincipal(principal), ctx);
			if (place.kind !== "read") throw unavailable();
			return place.folders.filter(folder => reach.folders.includes(folder) && pathBelow(at.uploads, folder) === undefined);
		};
		const check = async ({ file, folder }: Selection) => {
			const at = await reachMachine(await ctx.get(Things, {}), keep, workspace, machine, working);
			if (!at || !validMediaPath(file, kind) || !visibleMediaPath(at, file)) throw unavailable();
			if (folder !== undefined) {
				if (!visibleMediaPath(at, folder) || pathBelow(folder, at.home) !== undefined || !pathBelow(folder, file)?.length) throw unavailable();
				const entry = await files.info({ path: folder }, working);
				if (entry.path !== folder || entry.kind !== "directory") throw unavailable();
			}
			if (await reachablePath(at, reach, workspace, file, working) !== file) throw unavailable();
			const opened = await at.env.openBinaryReader(file, { noFollow: true }, working);
			if (!opened.ok) throw unavailable();
			try {
				const info = await opened.value.info(working);
				if (!info.ok || info.value.kind !== "file" || info.value.path !== file) throw unavailable();
				const now = await files.info({ path: file }, working);
				if (now.kind !== "file" || now.path !== file || now.size !== info.value.size) throw unavailable();
				verify();
				return `${info.value.size}:${info.value.mtimeMs}`;
			} finally { await opened.value.close(BACKGROUND_CONTEXT); }
		};
		const result = await run({ files, working, readFolders, check });
		verify();
		return result;
	} finally { lost.abort(); }
}
