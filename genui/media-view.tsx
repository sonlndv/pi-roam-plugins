import { Button } from "@earendil-works/elanor-react";
import { type PlainAccess, useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { FilePane } from "@earendil-works/pi-roam/v1/web/files";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { InlineUploads, readMedia, type MediaSpec } from "./media.ts";
import { sessionOf, type Target } from "./v2/target.ts";
import styles from "./media.module.css";
import cardStyles from "./genui.module.css";

const none = [] as const;

export function MediaView({ source, snippet }: { source: string; snippet: HTMLElement }) {
	let spec: MediaSpec;
	try { spec = readMedia(source); } catch { return <p>Invalid inline media. Use a supported file from this session’s uploads.</p>; }
	const target = sessionOf(snippet);
	if (!target) return null;
	return <Preview {...{ spec, target, snippet }} />;
}

function Preview({ spec, target, snippet }: { spec: MediaSpec; target: Target; snippet: HTMLElement }) {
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
			{machine && near ? <Reader key={machine} {...{ spec, target, machine }} />
				: <small>{where.kind === "loading" || machine ? `Loading ${spec.kind}…` : "Inline preview unavailable on this machine."}</small>}
		</figure>
	);
}

function Reader({ spec, target, machine }: { spec: MediaSpec; target: Target; machine: MachineId }) {
	const params = { workspace: target.session, machine };
	const allowed = useHeld(InlineUploads, params, none);
	const files = useHeld(Files, params, none);
	if (allowed.kind === "ready" && files.kind === "ready")
		return <Authorized key={spec.path} {...{ spec, machine }} verify={allowed.held.plain} files={files.held.plain} />;
	return <small>{allowed.kind === "loading" || files.kind === "loading" ? `Loading ${spec.kind}…` : "Inline preview unavailable."}</small>;
}

function Authorized({ spec, machine, verify, files }: { spec: MediaSpec; machine: MachineId; verify: PlainAccess<typeof InlineUploads>; files: PlainAccess<typeof Files> }) {
	const { overlap } = useAction(files);
	const side = useSessionSide();
	const [resolved, setResolved] = useState<{ path: string; url: string }>();
	const [failed, setFailed] = useState(false);
	const [attempt, retry] = useState(0);
	useEffect(() => {
		let live = true;
		void overlap(async (ctx) => {
			const path = await verify.resolve({ kind: spec.kind, path: spec.path }, ctx);
			if (!live) return;
			const { url } = await files.download({ path, lasts: "day" }, ctx);
			const address = new URL(url, window.location.href);
			if (address.origin !== window.location.origin || !/^https?:$/.test(address.protocol)) throw new Error("Expected a Pi file address.");
			return { path, url: address.href };
		}).then((result) => {
			if (!live) return;
			if (result.kind === "done" && result.value) setResolved(result.value);
			else setFailed(true);
		});
		return () => { live = false; };
	}, [attempt, overlap, files, verify, spec.kind, spec.path]);
	const open = resolved && side ? () => side.open(FilePane, { machine, path: resolved.path }, { pending: true, focus: true }) : undefined;
	return (
		<>
			{failed ? <small role="status">Inline preview unavailable.</small> : !resolved ? <small>Loading {spec.kind}…</small>
				: spec.kind === "image" ? (
					open ? <button className={styles.pictureButton} onClick={open} aria-label={`Open ${spec.label} in file viewer`}>
						<img alt={spec.label} src={resolved.url} loading="lazy" decoding="async" onError={() => setFailed(true)} />
					</button> : <img alt={spec.label} src={resolved.url} loading="lazy" decoding="async" onError={() => setFailed(true)} />
				) : <video aria-label={spec.label} src={resolved.url} controls playsInline preload="metadata" onError={() => setFailed(true)} />}
			{(open || failed) && <div className={styles.actions}>
				{open && (spec.kind === "video" || failed) && <Button hierarchy="tertiary" density="compact" onClick={open}>Open in file viewer</Button>}
				{failed && <Button hierarchy="tertiary" density="compact" onClick={() => { setFailed(false); setResolved(undefined); retry(attempt + 1); }}>Retry preview</Button>}
			</div>}
		</>
	);
}
