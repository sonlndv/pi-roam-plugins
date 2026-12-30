import { Button } from "@earendil-works/elanor-react";
import { readTheme, watchTheme } from "./theme.ts";
import { useLayoutEffect, useRef, useState } from "react";
import { frameHTML } from "./dist/frame.ts";
import type { Collect } from "./v2/legacy.ts";
import styles from "./genui.module.css";

type Offer = { kind: "draft" | "link" | "copy"; text: string };

// The frame can only offer text. Clipboard, navigation and draft changes require
// a separate click on the host preview. Never interpolate a spec into srcDoc.
export function Card({ source, collect, snippet, sample }: {
	source: string; collect?: Collect; snippet?: HTMLElement; sample?: string | null;
}) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState(0);
	const [offer, setOffer] = useState<Offer>();
	const [status, setStatus] = useState("");
	useLayoutEffect(() => {
		const element = frame.current!;
		function receive({ source: sender, data, origin }: MessageEvent) {
			if (!sender || sender !== element.contentWindow || origin !== "null" || !data) return;
			if (typeof data !== "object" || Array.isArray(data) || Object.keys(data).length !== 2) return;
			if (data.kind === "height" && Number.isFinite(data.height) && data.height > 0) {
				setHeight(Math.min(1600, Math.ceil(data.height)));
				return;
			}
			const { kind, text } = data;
			if (typeof text !== "string" || !text.trim() || text.length > 32000) return;
			if (kind === "link" && !/^https:\/\//i.test(text)) return;
			if (kind === "draft" || kind === "copy" || kind === "link") {
				setOffer({ kind, text });
				setStatus("");
			}
		}
		window.addEventListener("message", receive);
		const stop = watchTheme(() => {
			element.contentWindow?.postMessage({ kind: "theme", theme: readTheme(element) }, "*");
		});
		return () => {
			stop();
			window.removeEventListener("message", receive);
		};
	}, []);
	useLayoutEffect(() => {
		if (!height || !snippet) return;
		snippet.classList.add(styles.replaced);
		return () => snippet.classList.remove(styles.replaced);
	}, [height, snippet]);
	return <div className={styles.card}>
		<iframe title="Interactive GenUI card" ref={frame} sandbox="allow-scripts" referrerPolicy="no-referrer"
			style={{ height }} srcDoc={frameHTML} onLoad={({ currentTarget }) => {
				const show = { kind: "show", source, theme: readTheme(currentTarget) };
				currentTarget.contentWindow?.postMessage(sample === undefined ? show : { ...show, sample }, "*");
			}} />
		{offer && <div className={styles.review} role="region" aria-label="Card offer">
			<strong>{offer.kind === "draft" ? "Proposed reply" : offer.kind === "link" ? "External link" : "Copy text"}</strong>
			<pre>{offer.text}</pre>
			<div className={styles.actions}>
				{offer.kind === "draft" && collect && <Button hierarchy="primary" density="compact" onClick={() => {
					const error = collect(frame.current!, offer.text);
					if (error) setStatus(error);
					else setOffer(undefined);
				}}>Add to reply</Button>}
				{offer.kind === "link" && <a target="_blank" rel="noopener noreferrer" href={offer.text}>Open link</a>}
				<Button hierarchy="secondary" density="compact" onClick={async () => {
					try { await navigator.clipboard.writeText(offer.text); setStatus("Copied"); }
					catch { setStatus("Select and copy the text above."); }
				}}>Copy</Button>
				<Button hierarchy="tertiary" density="compact" onClick={() => setOffer(undefined)}>Dismiss</Button>
				<span role="status">{status}</span>
			</div>
		</div>}
	</div>;
}
