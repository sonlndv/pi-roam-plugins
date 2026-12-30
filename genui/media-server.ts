import { allow, appendedPath, constant, deny, forbidden, invalid, pathBelow, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerOfPrincipal, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { placeAccess } from "@earendil-works/pi-roam/v1/server/files";
import { requireInlineDisplay } from "./media-display-server.ts";
import { InlineUploads, mediaKind } from "./media.ts";

export function serveInlineUploads(host: FacetHost<PiRoamPrincipal>) {
	host.serve(InlineUploads, ({ workspace, machine }, _principal, _admitted, self) => {
		const things = self.get(Things, {});
		const connections = self.registry(MachineConnections);
		return {
			async resolve({ path, kind, display }, ctx) {
				await requireInlineDisplay(ctx, display);
				if (path.length > 1024 || mediaKind(path) !== kind) throw invalid("args", "Unsupported inline media.");
				const at = await reachMachine(things, connections.value, workspace, machine, ctx);
				const folder = at && appendedPath(at.uploads, workspace);
				if (!at || !folder || pathBelow(folder, path)?.length !== 1) throw forbidden("Use a file from this session’s uploads.");
				const uploads = await at.env.canonicalPath(at.uploads, ctx);
				const file = await at.env.canonicalPath(path, ctx);
				const sessionFolder = uploads.ok && appendedPath(uploads.value, workspace);
				// Do not follow a file (or the session folder) out of the session's upload scope.
				if (!sessionFolder || !file.ok || pathBelow(sessionFolder, file.value)?.length !== 1 || mediaKind(file.value) !== kind)
					throw forbidden("Inline media is unavailable in this session’s uploads.");
				await requireInlineDisplay(ctx, display);
				return file.value;
			},
		};
	}, {
		admit(params, principal, self) {
			const caller = callerOfPrincipal(principal);
			if (caller.kind !== "person") return constant(deny("Inline media is for people."));
			return self.derive([placeAccess(params, caller, self)], ([access]) =>
				access.kind === "none" ? deny(access.denial.text, access.denial.message) : allow({}));
		},
	});
}
