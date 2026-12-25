import { Button, TextArea } from "@earendil-works/elanor-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { InlineReply } from "./inline-reply.tsx";
import { deferrals } from "./decision.ts";
import type { decisions, preview, Round } from "./round.ts";
import styles from "./panel.module.css";

type Props = {
	summary: ReturnType<typeof decisions>;
	children?: ReactNode;
};

// Leave the actions in flow so a long Round never covers its own questions.
function RoundBar({ summary: { drafts, notes }, children }: Props) {
	const bar = useRef<HTMLDivElement>(null);

	const deferred = drafts.filter(({ selected }) => deferrals.includes(selected)).length;
	const unanswered = drafts.filter(({ selected }) => !selected).length;
	const first = drafts.findIndex(({ selected }) => !selected);
	function jump() {
		const prompt = bar.current!.closest("dialog")!.querySelectorAll<HTMLElement>("[data-round-question]")[first];
		prompt.focus({ preventScroll: true });
		prompt.scrollIntoView({ block: "center" });
	}
	return (
		<div className={styles.bar} ref={bar} role="group" aria-label="Round summary">
			<div className={styles.actions} aria-live="polite">
				<span>{drafts.length - deferred - unanswered} answered</span>
				<span>{deferred} deferred</span>
				{unanswered ? (
					<Button
						hierarchy="secondary"
						density="compact"
						aria-label={`${unanswered} unanswered · Go to question ${drafts[first].q.id}`}
						onClick={jump}
					>
						{unanswered} unanswered
					</Button>
				) : (
					<span>0 unanswered</span>
				)}
				<span>
					{notes} {notes === 1 ? "note" : "notes"}
				</span>
			</div>
			{children}
		</div>
	);
}

type ReviewProps = Props & {
	title: string;
	inline?: boolean;
	round: Round;
	reply: ReturnType<typeof preview>;
	disabled: boolean;
	save: (next: Round, mode?: "typing") => void;
	flush?: () => void;
	submit: (trigger?: HTMLElement) => void;
	unavailable?: string;
};

export function RoundReview({
	summary,
	title,
	inline,
	round,
	reply,
	disabled,
	save,
	flush,
	submit,
	unavailable,
	children,
}: ReviewProps) {
	const [review, setReview] = useState<Round["edit"]>();
	const [showPreview, setShowPreview] = useState(false);
	const editor = useRef<HTMLLabelElement>(null);
	const text = round.edit?.text ?? reply.base;
	const sensitive = summary.drafts.some(({ q }) => q.sensitive);
	// Never leave a stale sensitive edit visible after the choices change.
	// The exact reply is available inline; opening the editor is optional.
	const open = !!review && (!sensitive || (review.base === reply.base && review.text === text));
	if (review && !open) setReview(undefined);
	useLayoutEffect(() => {
		if (!open) return;
		const area = editor.current?.querySelector("textarea");
		if (!area) return;
		area.focus({ preventScroll: true });
		// Opening from the footer can insert the editor below the visible pane.
		// Center it once after the transcript has accounted for the new height.
		const frame = requestAnimationFrame(() => {
			if (document.activeElement === area) area.scrollIntoView({ block: "center" });
		});
		return () => cancelAnimationFrame(frame);
	}, [open]);
	const previewToggle = inline && !sensitive;
	const reviewLabel = previewToggle ? (showPreview ? "Hide preview" : "Preview reply")
		: inline ? (open ? "Show preview" : "Edit reply") : (open ? "Close review" : "Review reply");
	const buttons = (
		<div className={styles.actions}>
			{round.edit && !open && <span>Edited</span>}
			<Button hierarchy="primary" density={inline ? undefined : "compact"} disabled={disabled} onClick={(event) => submit(event.currentTarget)}>
				{inline ? round.revision ? "Send revised reply" : "Send reply" : round.revision ? "Submit revision" : "Submit"}
			</Button>
			<Button hierarchy="secondary" density={inline ? undefined : "compact"}
				aria-expanded={previewToggle ? showPreview : open}
				disabled={inline && sensitive && !open && !!reply.error}
				onClick={() => {
					if (previewToggle) {
						setShowPreview(!showPreview);
						setReview(undefined);
					} else setReview(open ? undefined : { text, base: reply.base });
				}}>
				{reviewLabel}
			</Button>
		</div>
	);
	return (
		<>
			{open && (
				<label className={styles.stack} ref={editor}>
					Reply to Pi · No action is authorized.
					{round.revision > 0 && (
						<strong>
							Revision {round.revision} · {title}
						</strong>
					)}
					<TextArea
						aria-label="Reply to Pi"
						rows={5}
						maxLength={32000}
						value={text}
						onBlur={flush}
						onValueChange={(value) => {
							setReview({ text: value, base: reply.base });
							save({ ...round, edit: { text: value, base: round.edit?.base ?? reply.base } }, "typing");
						}}
					/>
				</label>
			)}
			{!open && sensitive && !reply.error && (inline
				? <InlineReply label="Reply preview" text={reply.text} />
				: <pre aria-label="Reply preview">{reply.text}</pre>)}
			{children}
			{(reply.error || unavailable) && <span>{reply.error || unavailable}</span>}
			{inline ? (
				<div className={styles.stack}>
					{buttons}
					{!sensitive && showPreview && !open && <>
						<InlineReply label="Reply preview" text={summary.drafts[0]?.selected ? reply.text : "Choose an option to preview your reply."} />
						<div className={styles.actions}><Button hierarchy="tertiary" disabled={!summary.drafts[0]?.selected} onClick={() => setReview({ text, base: reply.base })}>Edit reply</Button></div>
					</>}
				</div>
			) : <RoundBar summary={summary}>{buttons}</RoundBar>}
		</>
	);
}
