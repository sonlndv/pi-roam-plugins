import { defineFacet, type Ctx, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { Http, serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { ActionApproval } from "./v2/approval.ts";
import { serveLiveState } from "./live-state-server.ts";
import { LiveStore } from "./live-state-store.ts";
import { servePrivateState } from "./v2/storage-server.ts";
import { serveInlineDisplay } from "./media-display-server.ts";
import { serveMediaPermissions } from "./media-permission-server.ts";
import { PermissionStore } from "./media-permission-store.ts";
import { serveProjectMedia, ProjectMediaStore } from "./project-media-server.ts";
import { serveInlineUploads } from "./media-server.ts";
import { scriptHash, styleHash } from "./dist/policy.ts";

// A srcdoc frame inherits the page policy, even at an opaque origin. Allow
// exactly the two static, build-time resources. No route or inline wildcard.
export default defineFacet((host, self) => {
	servePrivateState(host);
	serveLiveState(host);
	serveInlineUploads(host);
	serveProjectMedia(host);
	serveMediaPermissions(host);
	serveInlineDisplay(host);
	self.contribute(SessionRemoved, clearGenuiSession);
	serveRequestTypes(self, [ActionApproval]);
	self.contribute(Http, { csp: {
		"frame-src": ["'self'"],
		"script-src": [scriptHash],
		"style-src": [styleHash],
	} });
});

/** Each store owns its cleanup. None of these calls remove the reader's Pi-wide display policy. */
export async function clearGenuiSession(workspace: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const cleanup = await Promise.allSettled([
		(async () => (await ctx.get(ProjectMediaStore, {})).remove({ workspace }, ctx))(),
		(async () => (await ctx.get(PermissionStore, {})).remove({ workspace }, ctx))(),
		(async () => (await ctx.get(LiveStore, {})).removeSession({ session: workspace }, ctx))(),
	]);
	const failures = cleanup.flatMap(result => result.status === "rejected" ? [result.reason] : []);
	if (failures.length) throw new AggregateError(failures, "GenUI session cleanup failed.");
}
