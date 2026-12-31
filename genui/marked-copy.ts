import type { MentionChip } from "@earendil-works/pi-roam/v1/web/mentions";
import type { Attach } from "@earendil-works/pi-roam/v1/web/transcript";
import { paint, type Mark } from "./markup.ts";

export type Delivery =
	| { kind: "blocked" | "failed" | "oversize" | "added" }
	| { kind: "landed"; chip: MentionChip };

type Route = {
	current(): boolean;
	allowed(): Promise<boolean>;
	encode(): Promise<File>;
	upload: Attach["upload"];
	append(chip: MentionChip): boolean;
	signal: AbortSignal;
};

export async function attachCopy(route: Route, chip?: MentionChip): Promise<Delivery> {
	const active = () => !route.signal.aborted && route.current();
	const valid = async () => active() && await route.allowed() && active();
	try {
		if (!chip) {
			const file = await route.encode();
			if (file.size > 25_000_000) return { kind: "oversize" };
			if (!await valid()) return { kind: "blocked" };
			const result = await route.upload(file, () => {}, route.signal);
			if (result.kind !== "landed") return { kind: "failed" };
			chip = { ...result.mention, id: crypto.randomUUID() };
		}
		if (await valid() && route.append(chip)) return { kind: "added" };
	} catch {
		if (!chip) return { kind: "failed" };
	}
	return { kind: "landed", chip };
}

export function snapshot(element: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement) {
	const width = element instanceof HTMLImageElement ? element.naturalWidth :
		element instanceof HTMLVideoElement ? element.videoWidth : element.width;
	const height = element instanceof HTMLImageElement ? element.naturalHeight :
		element instanceof HTMLVideoElement ? element.videoHeight : element.height;
	if (!width || !height || width * height > 16_000_000 || Math.max(width, height) > 8192) throw new Error("Unsupported size");
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("No canvas");
	ctx.drawImage(element, 0, 0);
	return { canvas, ctx };
}

export async function markedFile(source: HTMLCanvasElement, marks: readonly Mark[], name: string) {
	const { canvas, ctx } = snapshot(source);
	paint(ctx, canvas, marks);
	const png = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/png"));
	if (!png) throw new Error("Could not encode image");
	return new File([png], name, { type: "image/png" });
}
