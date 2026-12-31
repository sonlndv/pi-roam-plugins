import { Button, ImageViewer, type ImageViewerHandle, type ImageViewerItem } from "@earendil-works/elanor-react";
import { withAbortSignal, type Context } from "@earendil-works/pi-roam/v1";
import { type PlainAccess, useAction, useHeld, useSheet } from "@earendil-works/pi-roam/v1/web";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { createContext, useContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DisplayIntent } from "./media-display.ts";
import { InlineUploads, ProjectMedia, type PreviewSpec } from "./media.ts";
import { MediaRequestReader } from "./media-request.tsx";
import { mediaAddress } from "./media-url.ts";
import { sessionOf, type Target } from "./v2/target.ts";
import styles from "./media.module.css";
import cardStyles from "./genui.module.css";

export type GalleryPicture = ImageViewerItem & { origin: HTMLButtonElement };
type GalleryPreview = {
	index: number;
	count: number;
	item: GalleryPicture | "loading" | "failed";
	step(index: number): void;
	close(): void;
};
export type PictureRequest = {
	deliver: (item: GalleryPicture | "failed") => void;
	release: () => void;
};
export const GallerySlide = createContext<{ active: boolean; expand?(): void; request?: PictureRequest } | undefined>(undefined);

const none = [] as const;
const unavailable = "Inline preview unavailable. Check access to the original file.";

export function MediaView({ spec, snippet, intent }: { spec?: PreviewSpec; snippet: HTMLElement; intent?: DisplayIntent }) {
	if (!spec) return <p>Invalid inline media. Use an upload or a registered project preview.</p>;
	const target = sessionOf(snippet);
	if (!target) return null;
	return <Preview {...{ spec, target, snippet, intent }} />;
}

function Preview({ spec, target, snippet, intent }: { spec: PreviewSpec; target: Target; snippet: HTMLElement; intent?: DisplayIntent }) {
	const where = useConversationLocation(target.session, target.conversation);
	const location = where.kind === "ready" && where.key === target.conversation ? where.chosen : undefined;
	const machine = location?.machine;
	const root = useRef<HTMLElement>(null);
	const [near, setNear] = useState(false);
	const requested = useContext(GallerySlide)?.request;
	useLayoutEffect(() => {
		if (requested) setNear(true);
	}, [requested]);
	useLayoutEffect(() => {
		snippet.classList.add(cardStyles.replaced);
		return () => { snippet.classList.remove(cardStyles.replaced); };
	}, [snippet]);
	useEffect(() => {
		if (near || !root.current) return;
		if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
		const observer = new IntersectionObserver((entries) => {
			if (entries.some((entry) => entry.isIntersecting)) setNear(true);
		}, { rootMargin: "240px" });
		observer.observe(root.current);
		return () => observer.disconnect();
	}, [near]);
	return (
		<figure ref={root} className={styles.preview} data-genui-media={spec.kind}>
			<figcaption>{spec.caption || spec.label}</figcaption>
			{!intent ? null : machine && near ? <Reader key={JSON.stringify([target, location, spec.kind, intent])}
				{...{ spec, target, machine, intent }} />
				: where.kind === "loading" || machine ? <Pending spec={spec} loading />
				: <small role="status">Inline preview unavailable on this machine.</small>}
		</figure>
	);
}

type ProjectSpec = Extract<PreviewSpec, { projectRef: string }>;
type UploadSpec = Extract<PreviewSpec, { path: string }>;
type ReaderProps<S = PreviewSpec> = { spec: S; target: Target; machine: MachineId; intent: DisplayIntent };
function Reader({ spec, target, machine, intent }: ReaderProps) {
	if ("requestRef" in spec) return <MediaRequestReader key={spec.requestRef} {...{ spec, target, machine, intent }} />;
	return "projectRef" in spec
		? <ProjectReader key={spec.projectRef} {...{ spec, target, machine, intent }} />
		: <UploadReader key={spec.path} {...{ spec, target, machine, intent }} />;
}

function UploadReader({ spec, target, machine, intent }: ReaderProps<UploadSpec>) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(InlineUploads, params, none);
	const files = useHeld(Files, params, ["access"]);
	const verify = allowed.kind === "ready" ? allowed.held.plain : undefined;
	const resolve = useCallback((ctx: Context) => verify!.resolve({ path: spec.path, kind: spec.kind, display: intent }, ctx), [verify, intent, spec.path, spec.kind]);
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, resolve }} files={files.held.plain} />;
	return <Pending {...{ spec }} loading={allowed.kind === "loading" || files.kind === "loading"} />;
}

function ProjectReader({ spec, target, machine, intent }: ReaderProps<ProjectSpec>) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(ProjectMedia, { ...params, conversation: target.conversation }, none);
	const files = useHeld(Files, params, ["access"]);
	const verify = allowed.kind === "ready" ? allowed.held.plain : undefined;
	const resolve = useCallback((ctx: Context) => verify!.resolve({ id: spec.projectRef, kind: spec.kind, display: intent }, ctx), [verify, intent, spec.projectRef, spec.kind]);
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, resolve }} files={files.held.plain} />;
	return <Pending {...{ spec }} loading={allowed.kind === "loading" || files.kind === "loading"} />;
}

function Pending({ spec, loading }: { spec: PreviewSpec; loading: boolean }) {
	const requested = useContext(GallerySlide)?.request;
	useLayoutEffect(() => {
		if (!loading) requested?.deliver("failed");
	}, [loading, requested]);
	return <small className={loading ? styles.loading : undefined} role="status">{loading ? `Loading ${spec.kind}…` : unavailable}</small>;
}

type Display =
	| { phase: "loading" | "checking" | "unavailable" | "undisplayable" }
	| { phase: "fetching" | "ready"; path: string; url: string; modified: number; size: number };

function Authorized({ spec, resolve, files }: { spec: PreviewSpec; resolve: (ctx: Context) => Promise<string>; files: PlainAccess<typeof Files> }) {
	const { overlap } = useAction(files);
	const [display, show] = useState<Display>({ phase: "loading" });
	const [attempt, retry] = useState(0);
	const request = useRef(0);
	const refocus = useRef(false);
	const button = useRef<HTMLButtonElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const picture = useRef<HTMLImageElement>(null);
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const url = "url" in display ? display.url : undefined;
	useLayoutEffect(() => {
		const player = video.current, image = picture.current;
		return () => {
			image?.removeAttribute("src");
			if (player) { player.pause(); player.removeAttribute("src"); player.load(); }
		};
	}, [url]);
	const loading = display.phase === "loading" || display.phase === "fetching" || display.phase === "checking";
	useLayoutEffect(() => {
		if (!refocus.current || loading) return;
		refocus.current = false;
		if (document.activeElement === document.body) (button.current ?? video.current)?.focus();
	}, [loading]);
	useLayoutEffect(() => {
		const current = ++request.current;
		const pending = new AbortController();
		show({ phase: "loading" });
		void overlap(async (ctx) => {
			const working = withAbortSignal(pending.signal, ctx);
			const path = await resolve(working);
			if (current !== request.current || pending.signal.aborted) return;
			const file = await files.info({ path }, working);
			if (file.path !== path || file.kind !== "file") return;
			const { url } = await files.download({ path, lasts: "day" }, working);
			return { path, url: mediaAddress(url), modified: file.modified, size: file.size };
		}).then(result => {
			if (current !== request.current) return;
			show(result.kind === "done" && result.value ? { phase: "fetching", ...result.value } : { phase: "unavailable" });
		});
		return () => { request.current++; pending.abort(); };
	}, [attempt, overlap, files, resolve]);

	async function checkFailedPreview(path: string) {
		const current = ++request.current;
		show({ phase: "checking" });
		const result = await overlap(async ctx => {
			if (await resolve(ctx) !== path || current !== request.current) return false;
			const file = await files.info({ path }, ctx);
			return file.path === path && file.kind === "file";
		});
		if (current === request.current) {
			show({ phase: result.kind === "done" && result.value ? "undisplayable" : "unavailable" });
		}
	}

	async function allowed() {
		if (display.phase !== "ready") return false;
		const current = request.current;
		const result = await overlap(async ctx => {
			if (await resolve(ctx) !== display.path) return false;
			const file = await files.info({ path: display.path }, ctx);
			return file.kind === "file" && file.path === display.path && file.size === display.size && file.modified === display.modified;
		});
		return current === request.current && result.kind === "done" && result.value;
	}

	async function expand(origin: HTMLButtonElement) {
		const element = picture.current;
		if (!element || display.phase !== "ready") return;
		const current = ++request.current;
		if (!await allowed()) {
			if (request.current === current) show({ phase: "unavailable" });
			return;
		}
		if (!origin.isConnected || origin.closest("[inert]") || element.currentSrc !== display.url) return;
		viewer.open({ index: 0, pictures: [{
			src: display.url, alt: spec.label, width: element.naturalWidth, height: element.naturalHeight,
		}] }, origin);
	}

	const failed = display.phase === "undisplayable" || display.phase === "unavailable";
	const slide = useContext(GallerySlide);
	const requested = slide?.request;
	useLayoutEffect(() => {
		if (slide && !slide.active) video.current?.pause();
	}, [slide?.active]);
	useLayoutEffect(() => requested?.release, [requested]);
	useLayoutEffect(() => {
		if (!requested) return;
		if (failed) { requested.deliver("failed"); return; }
		if (display.phase !== "ready") return;
		const origin = button.current, element = picture.current;
		let cancelled = false;
		void (async () => {
			try {
				if (!origin || !element || !await allowed() || !origin.isConnected || element.currentSrc !== display.url)
					throw new Error(unavailable);
				if (cancelled) return;
				requested.deliver({ origin, src: display.url, alt: spec.label,
					width: element.naturalWidth, height: element.naturalHeight });
			} catch {
				if (!cancelled) show({ phase: "unavailable" });
			}
		})();
		return () => { cancelled = true; };
	}, [requested, display, failed]);
	let content;
	if ("url" in display) {
		const loaded = () => show(current => current === display ? { ...display, phase: "ready" } : current);
		const onError = () => void checkFailedPreview(display.path);
		if (spec.kind === "image") {
			const image = <img ref={picture} alt={spec.label} src={display.url} loading={requested ? "eager" : "lazy"} decoding="async" onLoad={loaded} onError={onError} />;
			content = (
				<button ref={button} className={styles.pictureButton} onClick={event => slide?.expand ? slide.expand() : void expand(event.currentTarget)} aria-label={`Expand ${spec.label}`}>
					{image}
				</button>
			);
		} else {
			content = <video ref={video} aria-label={spec.label} src={display.url} controls playsInline preload="metadata"
				onPlay={event => { if (slide && !slide.active) event.currentTarget.pause(); }}
				onLoadedMetadata={loaded} onError={onError} />;
		}
	} else if (failed) {
		const message = spec.kind === "image" ? "This browser could not display the image." : "This browser could not play the video.";
		content = <small role="status">{display.phase === "undisplayable" ? message : unavailable}</small>;
	}
	return (
		<>
			{loading && <small className={styles.loading} role="status">
				{display.phase === "checking" ? "Checking file access…" : `Loading ${spec.kind}…`}
			</small>}
			{content}
			{!slide?.expand && spec.kind === "image" && display.phase === "ready" && <PicturePreview handle={viewer} />}
			{failed && <div className={styles.actions}>
				<Button ref={button} hierarchy="tertiary" density="compact" onClick={event => {
					refocus.current = event.detail === 0;
					retry(attempt + 1);
				}}>Retry preview</Button>
			</div>}
		</>
	);
}

export function PicturePreview({ handle, gallery }: {
	gallery?: GalleryPreview;
	handle: ImageViewerHandle<ImageViewerItem>;
}) {
	const sheet = useSheet();
	const index = gallery?.index;
	const count = gallery?.count;
	const item = gallery?.item;
	useLayoutEffect(() => {
		if (index === undefined || !count || !item || item === "loading") return;
		const picture = item === "failed" ? undefined : item;
		const pictures = Array.from({ length: count }, (_, slot): ImageViewerItem =>
			slot === index && picture ? picture : { src: "", width: 320, height: 120, alt: "" });
		handle.open({ index, pictures }, picture?.origin);
	}, [handle, index, count, item]);
	return <ImageViewer.Root handle={handle} open={sheet.isOpen("picture")}
		onIndexChange={(next, { reason }) => {
			if (reason !== "imperative-action" && sheet.isOpen("picture")) gallery?.step(next);
		}}
		onOpenChange={next => next ? sheet.open("picture", { ended: gallery?.close }) : sheet.close()}>
		<ImageViewer.Popup data-genui-picture="" zoom={{}}>
			<ImageViewer.Picture renderItem={gallery ? picture => picture === item ? null : <span /> : undefined} />
			{gallery && <>
				<ImageViewer.Count />
				<ImageViewer.Previous />
				<ImageViewer.Next />
				{typeof item === "string" && <span role="status" className={styles.pictureStatus}>
					{item === "loading" ? "Loading picture…" : "Picture unavailable"}
				</span>}
			</>}
			<ImageViewer.Close aria-label="Close preview" />
		</ImageViewer.Popup>
	</ImageViewer.Root>;
}
