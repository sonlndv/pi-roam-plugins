import { Button, TextArea } from "@earendil-works/elanor-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { AnswerEditor } from "./answer-editor.tsx";
import { ReadingSuspended } from "./analysis-local.ts";
import { AnalysisEditor } from "./analysis-editor.tsx";
import { DecisionEditor } from "./decision-editor.tsx";
import { OriginalEvidence } from "./original-evidence.tsx";
import { InlineReply } from "./inline-reply.tsx";
import { revealAfterPin, revealIfObscured } from "./reveal.ts";
import { RoundReview } from "./round-bar.tsx";
import { PlanEditor, ResearchEditor } from "./review-editors.tsx";
import { offersKey } from "./legacy.ts";
import { decisions, includesPlan, preview, revise, sections, type Round } from "./round.ts";
import type { EditorProps, Fields, RoundSpec, Spec } from "./types.ts";
import styles from "./panel.module.css";

function Editor({ spec, inline, ...props }: EditorProps<Spec> & { inline?: boolean }) {
	switch (spec.kind) {
		case "answer":
			return <AnswerEditor {...props} spec={spec} />;
		case "decision":
			return <DecisionEditor {...props} spec={spec} inline={inline} />;
		case "plan":
			return <PlanEditor {...props} spec={spec} />;
		case "research":
			return <ResearchEditor {...props} spec={spec} />;
		case "analysis":
			return <AnalysisEditor {...props} spec={spec} />;
	}
}

function Recovery({ local, saved }: { local: Round; saved: Round }) {
	const [open, setOpen] = useState(false);
	const changes = Object.entries(local.fields).filter(([key, value]) => value !== saved.fields[key]);
	const text = [local.edit?.text, ...changes.map(([, value]) => value)].filter(Boolean).join("\n\n");
	if (!text) return null;
	return (
		<section aria-label="Private edits on this device">
			<Button hierarchy="secondary" density="compact" aria-expanded={open} onClick={() => setOpen(!open)}>
				{open ? "Hide unsynced edits" : "Show unsynced edits"}
			</Button>
			{open && <pre aria-label="Unsynced edits">{text}</pre>}
		</section>
	);
}

type Props = Pick<EditorProps<Spec>, "library" | "saveView"> & {
	spec: RoundSpec;
	inline?: boolean;
	focusReply?: () => boolean;
	focusDraft?: RefObject<boolean>;
	notices?: ReactNode;
	recovery?: Round;
	round: Round;
	save: (next: Round, mode?: "typing") => void;
	flush?: () => void;
	unsynced?: boolean;
	submit: (trigger?: HTMLElement) => void;
	busy: boolean;
	queued: boolean;
	status: string;
	unavailable?: string;
};

// Keep the same editor in the top layer while expanded. A portal into a
// second tree would lose focus, unsaved formula edits and the file handle.
export function Panel({ spec, inline, focusReply, focusDraft, notices, recovery, round, save, flush, unsynced, submit, busy, queued, status, unavailable, library, saveView }: Props) {
	const dialog = useRef<HTMLDialogElement>(null);
	const receipt = useRef<HTMLDivElement>(null);
	const resolving = useRef(false);
	const returning = useRef(false);
	const retry = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);
	const [inspect, setInspect] = useState(false);
	const [editing, setEditing] = useState(false);
	const { fields, edit, sent, pending } = round;
	const reply = useMemo(() => preview(spec, round), [spec, round]);
	const summary = useMemo(() => decisions(spec, fields), [spec, fields]);
	const change = (patch: Fields, mode?: "typing") => save({ ...round, fields: { ...fields, ...patch } }, mode);
	const disabled = !!(busy || status || unavailable || reply.error);
	const reserved = !!(sent || pending);
	const locked = reserved || busy;
	const concise = inline && !expanded;
	const selection = round.edit || sent?.text !== reply.text ? "Reply" : summary.drafts[0]?.selected || "Reply";
	useLayoutEffect(() => {
		if (editing) dialog.current?.querySelector<HTMLElement>("[data-reply-editor] textarea")?.focus();
	}, [editing]);
	useLayoutEffect(() => {
		if (!editing || locked || summary.drafts.length || expanded) return;
		const field = dialog.current?.querySelector<HTMLTextAreaElement>("[data-reply-editor] textarea");
		if (field) return revealAfterPin(field, "review");
	}, [editing, locked, summary.drafts.length, expanded]);
	useLayoutEffect(() => {
		if (!focusDraft?.current) return;
		focusDraft.current = false;
		if (document.activeElement !== document.body) return;
		const note = dialog.current?.querySelector("textarea");
		if (note) return note.focus();
		// Elanor registers radio positions during mount. Earlier focus makes ArrowDown jump to the first option.
		queueMicrotask(() => {
			if (document.activeElement === document.body)
				dialog.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
		});
	}, [focusDraft]);
	useLayoutEffect(() => {
		if (busy || (!sent && !pending) || !focusReply?.()) return;
		// Do not reclaim focus after the person moved into the composer or elsewhere.
		if (document.activeElement === document.body) {
			(sent ? receipt.current : retry.current)?.focus();
		}
	}, [busy, sent, pending, focusReply]);
	// A renderer can fail without an input event. Save only invalidated
	// defaults, never change locked submissions or an unsynced local draft.
	useLayoutEffect(() => {
		if (!locked && !status && !unsynced && Object.keys(summary.stale).length) change(summary.stale);
	});
	function expand() {
		const node = dialog.current!;
		if (node.matches(":modal")) {
			node.close();
			return;
		}
		node.removeAttribute("open");
		node.showModal();
		setExpanded(true);
	}
	useLayoutEffect(() => {
		// Sample local draft ownership only at conflict onset, not again on
		// later sync acknowledgements. A remote edit must not move this page.
		if (expanded || (!returning.current && !(reply.conflict && unsynced))) return;
		returning.current = false;
		const target = document.activeElement;
		if (!(target instanceof HTMLElement) || !dialog.current?.contains(target)) return;
		if (reply.conflict) return revealAfterPin(target, "conflict");
		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => revealIfObscured(target));
		});
		return () => cancelAnimationFrame(frame);
	}, [expanded, reply.conflict]);
	useLayoutEffect(() => {
		if (!resolving.current || reply.conflict) return;
		resolving.current = false;
		if (document.activeElement !== document.body) return;
		const root = dialog.current;
		const field = root?.querySelector<HTMLElement>("[data-reply-editor] textarea");
		(field ?? root?.querySelector<HTMLElement>("[data-review-toggle]"))?.focus();
	}, [reply.conflict]);
	function resolveEdit(keep: boolean) {
		resolving.current = true;
		save({ ...round, edit: keep ? { text: edit!.text, base: reply.base } : undefined });
	}
	const conflict = reply.conflict && !locked && (
		<div className={styles.stack}>
			<strong>Your answers changed. Replace your edited reply with these answers?</strong>
			{summary.drafts.some(({ q }) => q.sensitive) && <>
				<strong>Edited reply</strong>
				<pre aria-label="Edited reply">{edit!.text}</pre>
				<strong>Updated answers</strong>
			</>}
			<pre aria-label="Updated answers">{reply.base}</pre>
			<div className={styles.actions}>
				<Button hierarchy="secondary" density="compact" onClick={() => resolveEdit(false)}>
					Regenerate reply
				</Button>
				<Button
					hierarchy="secondary"
					density="compact"
					onClick={() => resolveEdit(true)}
				>
					Keep my text
				</Button>
			</div>
		</div>
	);
	return (
		<dialog
			data-draft-unsynced={unsynced || undefined}
			ref={dialog}
			open
			aria-label={spec.title}
			className={`${styles.card}${concise ? ` ${styles.inlineCard}` : ""}`}
			onClose={() => {
				returning.current = true;
				dialog.current?.setAttribute("open", "");
				setExpanded(false);
			}}
		>
			<div className={styles.head}>
				<strong>{spec.title}</strong>
				<Button hierarchy="tertiary" density="compact" onClick={expand}>
					{expanded ? "Back to chat" : "Expand"}
				</Button>
			</div>
			{round.previous && (
				<details aria-label="Previous submission">
					<summary>Previous submission</summary>
					<pre>{round.previous.text}</pre>
				</details>
			)}
			{sent && concise && (
				<div className={styles.stack}>
					<div className={styles.inlineReceipt}>
						<div ref={receipt} tabIndex={-1}>
							<strong>{selection}</strong>
							<div role="status" className={styles.delivery}>
								{queued ? "Queued" : "Sent"}{round.revision ? ` · Revision ${round.revision}` : ""}
							</div>
						</div>
						<div className={styles.actions}>
							<Button hierarchy="tertiary" aria-expanded={inspect} onClick={() => setInspect(!inspect)}>
								{inspect ? "Hide reply" : "View reply"}
							</Button>
							<Button hierarchy="tertiary" disabled={busy || !!status} onClick={() => {
								save(revise(round, spec));
								setEditing(false);
								setInspect(false);
								// Return to the question without moving the transcript.
								requestAnimationFrame(() => {
									if (document.activeElement === document.body)
										dialog.current?.querySelector<HTMLElement>("[data-round-question]")?.focus({ preventScroll: true });
								});
							}}>Revise reply</Button>
						</div>
					</div>
					{inspect && <InlineReply label="Exact reply" text={sent.text} />}
				</div>
			)}
			{sent && !concise && (
				<div className={styles.stack}>
					<div role="status" ref={receipt} tabIndex={-1}>
						{queued ? "Matching follow-up queued" : "Submitted to Pi"}
						{round.revision ? ` · Revision ${round.revision}` : ""}
					</div>
					<pre>{sent.text}</pre>
					<div className={styles.actions}>
						<Button hierarchy="secondary" density="compact" aria-expanded={inspect} onClick={() => setInspect(!inspect)}>
							{inspect ? "Collapse" : "Review details"}
						</Button>
						<Button
							hierarchy="secondary"
							density="compact"
							disabled={busy || !!status}
							onClick={() => {
								save(revise(round, spec));
								setEditing(false);
								setInspect(false);
							}}
						>
							Revise
						</Button>
					</div>
				</div>
			)}
			{(!sent || (!concise && inspect)) && (
				<div inert={busy || !!pending}>
					{reserved && <strong>Original card</strong>}
					{sections(spec, reserved ? {} : fields).map(({ spec: card, fields: local, prefix }) => {
						const patch = (updates: Fields, mode?: "typing") => change(Object.fromEntries(
							Object.entries(updates).map(([key, value]) => [prefix + key, value]),
						), mode);
						return (
							<section key={prefix} aria-label={prefix ? card.title : undefined} className={styles.stack}>
								{prefix && <strong>{card.title}</strong>}
								{card.context && <p className={styles.context}>{card.context}</p>}
								{!locked && card.kind === "plan" && !!(prefix || fields[offersKey]) && (
									<Button hierarchy="secondary" density="compact"
										onClick={() => patch({ "plan.review": includesPlan(card, local) ? "no" : "yes" })}>
										{includesPlan(card, local) ? "Remove plan review from reply" : "Include plan review"}
									</Button>
								)}
								{reserved ? <OriginalEvidence spec={card} /> : (
									<ReadingSuspended value={busy}>
										<Editor spec={card} inline={inline} fields={local} change={patch} {...{ library, saveView, flush }} />
									</ReadingSuspended>
								)}
							</section>
						);
					})}
				</div>
			)}
			{!locked && summary.drafts.length > 0 ? (
				<RoundReview title={spec.title} inline={inline} {...{ summary, round, reply, disabled, save, flush, submit, unavailable }}>
					{conflict}
				</RoundReview>
			) : !sent && (
				<div className={styles.footer}>
					{pending && !busy && (
						<div role="status" ref={retry} tabIndex={-1}>
							Delivery unconfirmed. {inline ? "" : "Check the conversation. "}Retry reuses the same request.
						</div>
					)}
					{!locked && editing && (
						<label data-reply-editor="">
							Reply to Pi
							<TextArea
								aria-label="Reply to Pi"
								rows={5}
								maxLength={32000}
								value={edit?.text ?? reply.base}
								onValueChange={(text) => save({ ...round, edit: { text, base: edit?.base ?? reply.base } }, "typing")}
								onBlur={flush}
							/>
						</label>
					)}
					{(!editing || locked || round.revision > 0) && (
						inline ? <InlineReply label={pending ? "Reserved reply" : "Reply preview"} text={pending?.text ?? reply.text} />
							: <pre aria-label="Reply preview">{pending?.text ?? reply.text}</pre>
					)}
					{conflict}
					{reply.error && <span>{reply.error}</span>}
					{unavailable && <span>{unavailable}</span>}
					<div className={styles.actions}>
						<Button hierarchy="primary" density="compact" disabled={disabled} onClick={(event) => submit(event.currentTarget)}>
							{busy ? "Sending…" : pending ? "Retry" : round.revision ? "Send revised reply" : "Send reply"}
						</Button>
						{!locked && (
							<Button hierarchy="secondary" density="compact" data-review-toggle="" aria-expanded={editing} onClick={(event) => {
								if (editing) event.currentTarget.focus();
								setEditing(!editing);
							}}>
								{editing ? "Show preview" : "Edit reply"}
							</Button>
						)}
					</div>
					{!unavailable && <small>Replies go to this conversation. No action is authorized.</small>}
				</div>
			)}
			{status && <div role="status">{status}</div>}
			{recovery && !inspect && <Recovery local={recovery} saved={round} />}
			{notices}
		</dialog>
	);
}
