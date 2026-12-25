import { defineFacet } from "@earendil-works/pi-roam/v1";
import { Http, serveRequestTypes } from "@earendil-works/pi-roam/v1/server";
import { ActionApproval } from "./v2/approval.ts";
import { servePrivateState } from "./v2/storage-server.ts";
import { serveInlineUploads } from "./media-server.ts";
import { scriptHash, styleHash } from "./dist/policy.ts";

// A srcdoc frame inherits the page policy, even at an opaque origin. Allow
// exactly the two static, build-time resources. No route or inline wildcard.
export default defineFacet((host, self) => {
	servePrivateState(host);
	serveInlineUploads(host);
	serveRequestTypes(self, [ActionApproval]);
	self.contribute(Http, { csp: {
		"frame-src": ["'self'"],
		"script-src": [scriptHash],
		"style-src": [styleHash],
	} });
});
