import { Button } from "@earendil-works/elanor-react";
import { PickRow, RowList, useAction } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState } from "react";
import type { MediaEnd } from "./media-permissions.ts";
import { useInlineDisplay, type DisplayWatch } from "./media-display-watch.ts";
import styles from "./media.module.css";

const ends = [
	{ value: "hour", label: "In 1 hour", action: "Allow for 1 hour" },
	{ value: "takeBack", label: "When I take it back", action: "Allow until I take it back" },
	{ value: "minutes", label: "In 15 minutes", action: "Allow for 15 minutes" },
	{ value: "hours", label: "In 4 hours", action: "Allow for 4 hours" },
	{ value: "day", label: "In a day", action: "Allow for a day" },
	{ value: "week", label: "In a week", action: "Allow for a week" },
] as const;

type Surface = "preferences" | "media-access" | "inline";
export function InlineDisplaySettings({ surface }: { surface: Exclude<Surface, "inline"> }) {
	const display = useInlineDisplay();
	return <InlineDisplayControls {...{ surface, display }} />;
}

export function ShowAnswerOnce({ onChoose, disabled = false }: { onChoose: () => void; disabled?: boolean }) {
	return <div className={styles.details}>
		<div className={styles.actions}>
			<Button data-inline-display-action="once" disabled={disabled} hierarchy="secondary" onClick={onChoose}>Show this answer once</Button>
		</div>
		<span>Only this answer, in this view. Private files still need separate approval.</span>
	</div>;
}

export function InlineDisplayControls({ surface, display, once, beforeChange }: {
	surface: Surface;
	display: DisplayWatch;
	once?: () => void;
	beforeChange?: () => void;
}) {
	const api = "api" in display ? display.api : undefined;
	const policy = "policy" in display ? display.policy : undefined;
	const [end, setEnd] = useState<MediaEnd>("hour");
	const [enable, setEnable] = useState(false);
	const [feedback, setFeedback] = useState<string>();
	const { run, pending } = useAction(api);
	const status = useRef<HTMLSpanElement>(null);
	const duration = useRef<HTMLDivElement>(null);
	const changeTrigger = useRef<HTMLElement>(null);
	const refocus = useRef(false);
	useLayoutEffect(() => {
		const from = changeTrigger.current;
		if (!enable || !from) return;
		changeTrigger.current = null;
		// Change replaces the focused button with the duration editor.
		const next = duration.current?.querySelector("button");
		const active = document.activeElement;
		// A modal can already have put focus on its own container after the removal.
		if (next && active !== next && (active === from || active?.contains(next))) next.focus();
	}, [enable]);
	useLayoutEffect(() => {
		if (!pending && refocus.current && status.current) {
			refocus.current = false;
			if (document.activeElement === document.body || document.activeElement?.matches("main[data-command-scope]"))
				status.current.focus({ preventScroll: true });
		}
	}, [pending, policy]);
	async function choose(mode: "allowed" | "blocked") {
		if (!api || !policy) return;
		const expectedRevision = policy.revision;
		beforeChange?.();
		refocus.current = true;
		setFeedback(undefined);
		const result = await run(ctx => api.choose(mode === "allowed" ? { mode, end, expectedRevision } : { mode, expectedRevision }, ctx));
		if (result.kind === "failed") setFeedback("Couldn’t confirm the change. Check the current setting before trying again.");
		if (result.kind === "done") { setEnable(false); setEnd("hour"); }
	}
	const until = policy?.until != null ? new Date(policy.until) : null;
	const allowed = policy?.mode === "allowed";
	const blocked = policy?.mode === "blocked";
	return <section className={styles.displaySetting} aria-label="Inline pictures and videos" data-genui-inline-setting={surface}>
		<strong>Show pictures and videos inline?</strong>
		<span>For you in all chats and projects on this Pi, including Global. Only files you can already view.</span>
		<span>Turning this off hides previews and stops playback on updated GenUI pages. It can’t recall files already loaded or cancel links already issued.</span>
		<span>Upload and project links can last a day. Private video links may work for up to an hour so you can seek, and private image links work once within 60 seconds.</span>
		<span role="status" ref={status} tabIndex={-1}>
			{"message" in display ? display.message : allowed ? until
				? <>On for you across this Pi until <time dateTime={until.toISOString()}>{until.toLocaleString()}</time>.</>
				: "On until you take it back."
				: blocked ? "Inline pictures and videos are off across this Pi. Your file access hasn’t changed."
				: "Waiting for your choice."}
		</span>
		{feedback && <span role="alert">{feedback}</span>}
		{allowed && <div className={styles.actions}>
			<Button disabled={pending} hierarchy="secondary" onClick={() => void choose("blocked")}>Take back inline display</Button>
		</div>}
		{blocked && !enable && <div className={styles.actions}>
			<Button hierarchy="secondary" onClick={event => {
				changeTrigger.current = event.currentTarget === document.activeElement ? event.currentTarget : null;
				setEnable(true);
			}}>Change inline display</Button>
		</div>}
		{policy && !allowed && (!blocked || enable) && <>
			<div ref={duration}><RowList><PickRow label={<span className={styles.displayDurationTitle}>Ends</span>} value={end} options={ends} onPick={pending ? undefined : value => setEnd(value as MediaEnd)} /></RowList></div>
			<div className={styles.actions}>
				<Button data-inline-display-action="allow" disabled={pending} onClick={() => void choose("allowed")}>
					{ends.find(option => option.value === end)?.action}
				</Button>
				{!blocked && <Button disabled={pending} hierarchy="tertiary" onClick={() => void choose("blocked")}>Block inline media</Button>}
			</div>
			{once && !blocked && <ShowAnswerOnce disabled={pending} onChoose={() => {
				beforeChange?.();
				once();
			}} />}
		</>}
	</section>;
}
