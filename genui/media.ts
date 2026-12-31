import { checkValue, method, obj, oneOf, opt, Server, SessionId, str, TypedPath, union, type Static } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { DisplayIntent } from "./media-display.ts";
import { genui } from "./plugin.ts";

export const MediaKind = oneOf("image", "video");
const labelFields = {
	kind: MediaKind,
	label: str({ min: 1, max: 240 }),
	caption: opt(str({ max: 500 })),
};
export const MediaSpec = obj({ ...labelFields, path: TypedPath });
export const MediaReference = str({ pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$" });
const ProjectMediaSpec = obj({ ...labelFields, projectRef: MediaReference });
export const MediaRequest = obj(labelFields);
const RequestMediaSpec = obj({ ...labelFields, requestRef: MediaReference });
const PreviewSpec = union([MediaSpec, ProjectMediaSpec, RequestMediaSpec]);
export type PreviewSpec = Static<typeof PreviewSpec>;
export const maxMediaPerAnswer = 4;
const images = /\.(?:png|jpe?g|webp|gif|avif|bmp)$/i;
const videos = /\.(?:mp4|m4v|webm|mov|ogv)$/i;

// Deliberately exclude SVG, HTML, audio, remote URLs and generic file embeds.
export function mediaKind(path: string) {
	return images.test(path) ? "image" : videos.test(path) ? "video" : undefined;
}

export function readMedia(source: string): PreviewSpec {
	if (source.length > 5000) throw new Error("Inline media definition is too long.");
	const spec = JSON.parse(source) as PreviewSpec;
	const invalid = checkValue(PreviewSpec, spec);
	if (invalid) throw new Error(invalid);
	if ("requestRef" in spec && /[/\\]/.test(spec.label + (spec.caption ?? "")))
		throw new Error("Describe the requested media without a path or URL.");
	if (!spec.label.trim() || ("path" in spec && !validMediaPath(spec.path, spec.kind)))
		throw new Error("Use a supported media file and a readable label.");
	return spec;
}

export function validMediaPath(path: string, kind: Static<typeof MediaKind>) {
	return path.length <= 1024 && !/^[a-z][a-z0-9+.-]*:\/\//i.test(path) && mediaKind(path) === kind;
}

// This authorizes no file capability: it only narrows which paths the browser
// should request through pi.files as the current reader.
export const InlineUploads = genui.remote("inline-uploads", {
	version: 2,
	params: { workspace: SessionId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { resolve: method(obj({ path: TypedPath, kind: MediaKind, display: DisplayIntent }), TypedPath) },
});

// Only the originating session's worker may register a reference. A reference
// preserves the original path; it is not a transfer URL or bearer capability.
const registration = {
	version: 1, params: { workspace: SessionId }, hostAddress: () => Server(), admission: obj({}), state: {},
	methods: { register: method(obj({
		conversation: ConversationKey, id: MediaReference, cwd: TypedPath, path: TypedPath, kind: MediaKind,
	}), MediaReference) },
};
export const RegisterProjectMedia = genui.remote("register-project-media", registration);
export const RegisterOriginalMedia = genui.remote("register-original-media", registration);

export const ProjectMedia = genui.remote("project-media", {
	version: 2,
	params: { workspace: SessionId, conversation: ConversationKey, machine: MachineId },
	hostAddress: () => Server(), admission: obj({}), state: {},
	methods: { resolve: method(obj({ id: MediaReference, kind: MediaKind, display: DisplayIntent }), TypedPath) },
});
