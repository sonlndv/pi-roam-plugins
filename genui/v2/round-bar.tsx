import { Button, TextArea } from "@earendil-works/elanor-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { InlineReply } from "./inline-reply.tsx";
import { deferrals } from "./decision.ts";
import { revealAfterPin } from "./reveal.ts";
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
	const selected = drafts.length - deferred - unanswered;
	const first = drafts.findIndex(({ selected }) => !selected);
	function jump() {
		const prompt = bar.current!.closest("dialog")!.querySelectorAll<HTMLElement>("[data-round-question]")[first];
		prompt.focus({ preventScroll: true });
		prompt.scrollIntoView({ block: "center" });
	}
	return (
		<div className={styles.bar} ref={bar} role="group" aria-label="Round summary">
			<div className={styles.actions} aria-live="polite">
				{selected > 0 && <span>{selected} selected</span>}
				{deferred > 0 && <span>{deferred} deferred</span>}
				{unanswered > 0 && (
					<Button
						hierarchy="secondary"
						density="compact"
						aria-label={`${unanswered} unanswered · Go to question ${drafts[first].q.id}`}
						onClick={jump}
					>
						{unanswered} unanswered
					</Button>
				)}
				{notes > 0 && <span>{notes} {notes === 1 ? "note" : "notes"}</span>}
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
	const open = !!review && (!sensitive || (!reply.conflict && review.base === reply.base && review.text === text));
	if (review && !open) setReview(undefined);
	useLayoutEffect(() => {
		if (!open) return;
		const area = editor.current?.querySelector("textarea");
		if (!area) return;
		area.focus({ preventScroll: true });
		return revealAfterPin(area, "review");
	}, [open]);
	const previewToggle = inline && !sensitive;
	const reviewLabel = previewToggle ? (showPreview ? "Hide preview" : "Preview reply")
		: inline ? (open ? "Show preview" : "Edit reply") : (open ? "Close review" : "Review reply");
	const buttons = (
		<div className={styles.actions}>
			{round.edit && !open && <span>Edited</span>}
			<Button hierarchy="primary" density={inline ? undefined : "compact"} disabled={disabled} onClick={(event) => submit(event.currentTarget)}>
				{round.revision ? "Send revised reply" : "Send reply"}
			</Button>
			<Button hierarchy="secondary" density={inline ? undefined : "compact"}
				data-review-toggle="" aria-expanded={previewToggle ? showPreview : open}
				disabled={sensitive && (reply.conflict || (inline && !open && !!reply.error && !round.edit))}
				onClick={(event) => {
					if (open) event.currentTarget.focus();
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
				<label data-reply-editor="" className={styles.stack} ref={editor}>
					Reply to Pi. No action is authorized.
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
			{reply.error && <span>{reply.error}</span>}
			{unavailable && <span>{unavailable}</span>}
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
