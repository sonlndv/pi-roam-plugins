import { Button } from "@earendil-works/elanor-react";
import { withAbortSignal, type Context } from "@earendil-works/pi-roam/v1";
import { type PlainAccess, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DisplayIntent } from "./media-display.ts";
import { InlineUploads, ProjectMedia, readMedia, type PreviewSpec } from "./media.ts";
import { MediaRequestReader } from "./media-request.tsx";
import { mediaAddress } from "./media-url.ts";
import { sessionOf, type Target } from "./v2/target.ts";
import styles from "./media.module.css";
import cardStyles from "./genui.module.css";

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
	const machine = where.kind === "ready" ? where.chosen?.machine : undefined;
	const root = useRef<HTMLElement>(null);
	const [near, setNear] = useState(false);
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
			{!intent ? null : machine && near ? <Reader key={JSON.stringify([target, where.kind === "ready" && where.chosen, spec.kind, intent])} {...{ spec, target, machine, intent }} />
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
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, machine, resolve }} files={files.held.plain} />;
	return <Pending {...{ spec }} loading={allowed.kind === "loading" || files.kind === "loading"} />;
}

function ProjectReader({ spec, target, machine, intent }: ReaderProps<ProjectSpec>) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(ProjectMedia, { ...params, conversation: target.conversation }, none);
	const files = useHeld(Files, params, ["access"]);
	const verify = allowed.kind === "ready" ? allowed.held.plain : undefined;
	const resolve = useCallback((ctx: Context) => verify!.resolve({ id: spec.projectRef, kind: spec.kind, display: intent }, ctx), [verify, intent, spec.projectRef, spec.kind]);
	if (verify && files.kind === "ready") return <Authorized key={JSON.stringify(files.held.data.access)} {...{ spec, machine, resolve }} files={files.held.plain} />;
	return <Pending {...{ spec }} loading={allowed.kind === "loading" || files.kind === "loading"} />;
}

function Pending({ spec, loading }: { spec: PreviewSpec; loading: boolean }) {
	return <small className={loading ? styles.loading : undefined} role="status">{loading ? `Loading ${spec.kind}…` : unavailable}</small>;
}

type Display =
	| { phase: "loading" | "checking" | "unavailable" }
	| { phase: "fetching" | "ready"; path: string; url: string }
	| { phase: "undisplayable"; path: string };

function Authorized({ spec, machine, resolve, files }: { spec: PreviewSpec; machine: MachineId; resolve: (ctx: Context) => Promise<string>; files: PlainAccess<typeof Files> }) {
	const { overlap, pending } = useAction(files);
	const side = useSessionSide();
	const [display, show] = useState<Display>({ phase: "loading" });
	const [attempt, retry] = useState(0);
	const request = useRef(0);
	const refocus = useRef(false);
	const button = useRef<HTMLButtonElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const picture = useRef<HTMLImageElement>(null);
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
		show({ phase: "loading" });
		void overlap(async (ctx) => {
			const working = withAbortSignal(pending.signal, ctx);
			const path = await resolve(working);
			if (current !== request.current || pending.signal.aborted) return;
			const { url } = await files.download({ path, lasts: "day" }, working);
			return { path, url: mediaAddress(url) };
		}).then(result => {
			if (current !== request.current) return;
			show(result.kind === "done" && result.value ? { phase: "fetching", ...result.value } : { phase: "unavailable" });
		});
		return () => { request.current++; pending.abort(); };
	}, [attempt, overlap, files, resolve]);

	async function recheck(path: string, action: "error" | "open") {
		const current = ++request.current;
		pendingOpen.current?.abort();
		const pending = pendingOpen.current = new AbortController();
		if (action === "error") show({ phase: "checking" });
		const result = await overlap(async ctx => {
			const working = withAbortSignal(pending.signal, ctx);
			if (await resolve(working) !== path || current !== request.current) return false;
			const file = await files.info({ path }, working);
			return file.path === path && file.kind === "file";
		});
		if (current !== request.current || pending.signal.aborted) return;
		if (result.kind !== "done" || !result.value) show({ phase: "unavailable" });
		else if (action === "error") show({ phase: "undisplayable", path });
		else side?.open(FilePane, { machine, path }, { pending: true, focus: true });
	}

	const open = side && "path" in display ? () => void recheck(display.path, "open") : undefined;
	const failed = display.phase === "undisplayable" || display.phase === "unavailable";
	let content;
	if ("url" in display) {
		const loaded = () => show(current => current === display ? { ...display, phase: "ready" } : current);
		const onError = () => void recheck(display.path, "error");
		if (spec.kind === "image") {
			const image = <img ref={picture} alt={spec.label} src={display.url} loading="lazy" decoding="async" onLoad={loaded} onError={onError} />;
			content = open ? (
				<button ref={button} className={styles.pictureButton} onClick={open} aria-label={`Open ${spec.label} in file viewer`}>
					{image}
				</button>
			) : image;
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
			{(failed || (spec.kind === "video" && open)) && <div className={styles.actions}>
				{open && <Button hierarchy="tertiary" density="compact" disabled={pending} onClick={open}>Open in file viewer</Button>}
				{failed && <Button ref={button} hierarchy="tertiary" density="compact" onClick={event => {
					refocus.current = event.detail === 0;
					retry(attempt + 1);
				}}>Retry preview</Button>}
			</div>}
		</>
	);
}
