import { checkValue, method, obj, oneOf, opt, Server, SessionId, str, TypedPath, type Static } from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { genui } from "./plugin.ts";

export const MediaSpec = obj({
	kind: oneOf("image", "video"),
	path: TypedPath,
	label: str({ min: 1, max: 240 }),
	caption: opt(str({ max: 500 })),
});
export type MediaSpec = Static<typeof MediaSpec>;
export const maxMediaPerAnswer = 4;
const images = /\.(?:png|jpe?g|webp|gif|avif)$/i;
const videos = /\.(?:mp4|m4v|webm)$/i;

// Deliberately exclude SVG, HTML, audio, remote URLs and generic file embeds.
export function mediaKind(path: string) {
	return images.test(path) ? "image" : videos.test(path) ? "video" : undefined;
}

export function readMedia(source: string): MediaSpec {
	if (source.length > 5000) throw new Error("Inline media definition is too long.");
	const spec = JSON.parse(source) as MediaSpec;
	const invalid = checkValue(MediaSpec, spec);
	if (invalid) throw new Error(invalid);
	if (/^[a-z][a-z0-9+.-]*:\/\//i.test(spec.path) || spec.path.length > 1024 || mediaKind(spec.path) !== spec.kind || !spec.label.trim())
		throw new Error("Use a full upload path, supported media type and readable label.");
	return spec;
}

// This authorizes no file capability: it only narrows which paths the browser
// should request through pi.files as the current reader.
export const InlineUploads = genui.remote("inline-uploads", {
	version: 1,
	params: { workspace: SessionId, machine: MachineId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: { resolve: method(obj({ path: TypedPath, kind: oneOf("image", "video") }), TypedPath) },
});
