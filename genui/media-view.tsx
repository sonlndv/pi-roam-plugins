import { Button, IconButton, ImageViewer, type ImageViewerHandle, type ImageViewerItem } from "@earendil-works/elanor-react";
import { ImageReview, type Review } from "./image-review.tsx";
import { snapshot } from "./marked-copy.ts";
import { pathBelow, withAbortSignal, type Context } from "@earendil-works/pi-roam/v1";
import { DockToRightIcon, type PlainAccess, useAction, useHeld, useSheet } from "@earendil-works/pi-roam/v1/web";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { createContext, useContext, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DisplayIntent } from "./media-display.ts";
import { InlineUploads, ProjectMedia, readMedia, type PreviewSpec } from "./media.ts";
import { MediaRequestReader } from "./media-request.tsx";
import { mediaAddress } from "./media-url.ts";
import { sessionOf, type Target } from "./v2/target.ts";
import styles from "./media.module.css";
import cardStyles from "./genui.module.css";

export type GalleryPicture = ImageViewerItem & { origin: HTMLButtonElement; open: (() => void) | undefined };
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
export const GallerySlide = createContext<{ active: boolean; expand(): void; request?: PictureRequest } | undefined>(undefined);

const none = [] as const;
const unavailable = "Inline preview unavailable. Check access to the original file.";

export function MediaView({ source, snippet, intent }: { source: string; snippet: HTMLElement; intent?: DisplayIntent }) {
	let spec: PreviewSpec;
	try { spec = readMedia(source); } catch { return <p>Invalid inline media. Use an upload or a registered project preview.</p>; }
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
				folder={location.folder} {...{ spec, target, machine, intent }} />
				: where.kind === "loading" || machine ? <Pending spec={spec} loading />
				: <small role="status">Inline preview unavailable on this machine.</small>}
		</figure>
	);
}

type ProjectSpec = Extract<PreviewSpec, { projectRef: string }>;
type UploadSpec = Extract<PreviewSpec, { path: string }>;
type ReaderProps<S = PreviewSpec> = { folder: string; spec: S; target: Target; machine: MachineId; intent: DisplayIntent };
function Reader({ spec, target, machine, intent, folder }: ReaderProps) {
	if ("requestRef" in spec) return <MediaRequestReader key={spec.requestRef} {...{ spec, target, machine, intent }} />;
	return "projectRef" in spec
		? <ProjectReader folder={folder} key={spec.projectRef} {...{ spec, target, machine, intent }} />
		: <UploadReader folder={folder} key={spec.path} {...{ spec, target, machine, intent }} />;
}

function UploadReader({ spec, target, machine, intent, folder }: ReaderProps<UploadSpec>) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(InlineUploads, params, none);
	const files = useHeld(Files, params, ["access"]);
	const verify = allowed.kind === "ready" ? allowed.held.plain : undefined;
	const resolve = useCallback((ctx: Context) => verify!.resolve({ path: spec.path, kind: spec.kind, display: intent }, ctx), [verify, intent, spec.path, spec.kind]);
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, machine, folder, resolve }} files={files.held.plain} />;
	return <Pending {...{ spec }} loading={allowed.kind === "loading" || files.kind === "loading"} />;
}

function ProjectReader({ spec, target, machine, intent, folder }: ReaderProps<ProjectSpec>) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(ProjectMedia, { ...params, conversation: target.conversation }, none);
	const files = useHeld(Files, params, ["access"]);
	const verify = allowed.kind === "ready" ? allowed.held.plain : undefined;
	const resolve = useCallback((ctx: Context) => verify!.resolve({ id: spec.projectRef, kind: spec.kind, display: intent }, ctx), [verify, intent, spec.projectRef, spec.kind]);
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, machine, folder, resolve }} files={files.held.plain} />;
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
	| { phase: "loading" | "checking" | "unavailable" }
	| { phase: "fetching" | "ready"; path: string; url: string; modified: number; size: number }
	| { phase: "undisplayable"; path: string };

function Authorized({ spec, machine, resolve, files, folder }: { folder: string; spec: PreviewSpec; machine: MachineId; resolve: (ctx: Context) => Promise<string>; files: PlainAccess<typeof Files> }) {
	const { overlap, pending } = useAction(files);
	const side = useSessionSide();
	const [display, show] = useState<Display>({ phase: "loading" });
	const [review, setReview] = useState<Review>();
	const [problem, setProblem] = useState<string>();
	const [attempt, retry] = useState(0);
	const request = useRef(0);
	const refocus = useRef(false);
	const button = useRef<HTMLButtonElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const picture = useRef<HTMLImageElement>(null);
	const [viewer] = useState(() => ImageViewer.createHandle<ImageViewerItem>());
	const pendingOpen = useRef<AbortController>(null);
	const url = "url" in display ? display.url : undefined;
	useLayoutEffect(() => {
		const player = video.current, image = picture.current;
		return () => {
			image?.removeAttribute("src");
			if (player) { player.pause(); player.removeAttribute("src"); player.load(); }
		};
	}, [url]);
	useLayoutEffect(() => () => pendingOpen.current?.abort(), []);
	const loading = display.phase === "loading" || display.phase === "fetching" || display.phase === "checking";
	useLayoutEffect(() => {
		if (!refocus.current || loading) return;
		refocus.current = false;
		if (document.activeElement === document.body) (button.current ?? video.current)?.focus();
	}, [loading]);
	useLayoutEffect(() => {
		const current = ++request.current;
		const pending = new AbortController();
		setReview(undefined);
		setProblem(undefined);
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

	async function recheck(path: string, action: "error" | "open") {
		const current = ++request.current;
		pendingOpen.current?.abort();
		const pending = new AbortController();
		if (action === "error") show({ phase: "checking" });
		else pendingOpen.current = pending;
		const result = await overlap(async ctx => {
			const working = withAbortSignal(pending.signal, ctx);
			if (await resolve(working) !== path || current !== request.current) return false;
			const file = await files.info({ path }, working);
			return file.path === path && file.kind === "file" && (action !== "open" || display.phase !== "ready" ||
				(file.size === display.size && file.modified === display.modified));
		});
		if (current !== request.current || pending.signal.aborted) return;
		if (result.kind !== "done" || !result.value) show({ phase: "unavailable" });
		else if (action === "error") show({ phase: "undisplayable", path });
		else side?.open(FilePane, { machine, path }, { pending: true, focus: true });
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

	const shareable = "path" in spec || ("projectRef" in spec && "path" in display && pathBelow(folder, display.path) !== undefined);
	async function expand(origin: HTMLElement) {
		const element = picture.current ?? video.current;
		if (!element || display.phase !== "ready") return;
		if (video.current && (video.current.readyState < 2 || video.current.seeking)) {
			setProblem("Play or pause on a loaded frame first.");
			return;
		}
		video.current?.pause();
		setProblem(undefined);
		const current = ++request.current;
		if (!await allowed()) {
			if (request.current === current) show({ phase: "unavailable" });
			return;
		}
		if (!origin.isConnected || element.currentSrc !== display.url) return;
		if (element instanceof HTMLImageElement) {
			viewer.open({ index: 0, pictures: [{
				src: display.url, alt: spec.label, width: element.naturalWidth, height: element.naturalHeight,
			}] }, origin);
			return;
		}
		try {
			const source = snapshot(element).canvas;
			setReview({ origin, source, shareable, frame: element.currentTime.toFixed(2) });
		} catch { setProblem("Couldn’t create a preview. Try the file viewer instead."); }
	}

	const open = side && "path" in display ? () => void recheck(display.path, "open") : undefined;
	const failed = display.phase === "undisplayable" || display.phase === "unavailable";
	const slide = useContext(GallerySlide);
	const requested = slide?.request;
	useLayoutEffect(() => {
		if (slide && (!slide.active || requested)) pendingOpen.current?.abort();
	}, [slide?.active, requested]);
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
				requested.deliver({ origin, open, src: display.url, alt: spec.label,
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
		const onError = () => void recheck(display.path, "error");
		if (spec.kind === "image") {
			const image = <img ref={picture} alt={spec.label} src={display.url} loading={requested ? "eager" : "lazy"} decoding="async" onLoad={loaded} onError={onError} />;
			content = (
				<button ref={button} className={styles.pictureButton} onClick={event => slide ? slide.expand() : void expand(event.currentTarget)} aria-label={`Expand ${spec.label}`}>
					{image}
				</button>
			);
		} else {
			content = <video ref={video} aria-label={spec.label} src={display.url} controls playsInline preload="metadata" onLoadedMetadata={loaded} onError={onError} />;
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
			{!slide && spec.kind === "image" && display.phase === "ready" && <PicturePreview handle={viewer} openFile={open} />}
			{review && display.phase === "ready" && <ImageReview {...review} label={spec.label} allowed={allowed} open={open} close={() => setReview(undefined)} />}
			{problem && <small role="status">{problem}</small>}
			{(failed || problem || (spec.kind === "video" && open)) && <div className={styles.actions}>
				{open && <Button hierarchy="tertiary" density="compact" disabled={pending} onClick={open}>Open in file viewer</Button>}
				{spec.kind === "video" && display.phase === "ready" && shareable && <Button hierarchy="tertiary" density="compact"
					data-mark-frame="" onClick={event => void expand(event.currentTarget)}>Mark frame</Button>}
				{failed && <Button ref={button} hierarchy="tertiary" density="compact" onClick={event => {
					refocus.current = event.detail === 0;
					retry(attempt + 1);
				}}>Retry preview</Button>}
			</div>}
		</>
	);
}

export function PicturePreview({ handle, openFile, gallery }: {
	gallery?: GalleryPreview;
	handle: ImageViewerHandle<ImageViewerItem>;
	openFile: (() => void) | undefined;
}) {
	const sheet = useSheet();
	const afterClose = useRef<(() => void) | undefined>(undefined);
	useLayoutEffect(() => () => { afterClose.current = undefined; }, []);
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
	function ended() {
		gallery?.close();
		const run = afterClose.current;
		afterClose.current = undefined;
		run?.();
	}
	return <ImageViewer.Root handle={handle} open={sheet.isOpen("picture")}
		onIndexChange={(next, { reason }) => {
			if (reason !== "imperative-action" && sheet.isOpen("picture")) gallery?.step(next);
		}}
		onOpenChange={next => next ? sheet.open("picture", { ended }) : sheet.close()}>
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
			{openFile && <ImageViewer.Actions aria-label="Picture actions">
				<IconButton aria-label="Open in file viewer" title="Open in file viewer" data-open-file=""
					onClick={() => { afterClose.current = openFile; sheet.close(); }}>
					<DockToRightIcon />
				</IconButton>
			</ImageViewer.Actions>}
			<ImageViewer.Close aria-label="Close preview" />
		</ImageViewer.Popup>
	</ImageViewer.Root>;
}
