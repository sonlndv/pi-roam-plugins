import { Button, TextArea } from "@earendil-works/elanor-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnswerEditor } from "./answer-editor.tsx";
import { AnalysisEditor } from "./analysis-editor.tsx";
import { DecisionEditor } from "./decision-editor.tsx";
import { InlineReply } from "./inline-reply.tsx";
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

type Props = Pick<EditorProps<Spec>, "library" | "saveView"> & {
	spec: RoundSpec;
	inline?: boolean;
	focusReply?: () => boolean;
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
export function Panel({ spec, inline, focusReply, round, save, flush, unsynced, submit, busy, queued, status, unavailable, library, saveView }: Props) {
	const dialog = useRef<HTMLDialogElement>(null);
	const receipt = useRef<HTMLDivElement>(null);
	const retry = useRef<HTMLDivElement>(null);
	const [expanded, setExpanded] = useState(false);
	const [inspect, setInspect] = useState(false);
	const [editing, setEditing] = useState(false);
	const { fields, edit, sent, pending } = round;
	const reply = useMemo(() => preview(spec, round), [spec, round]);
	const summary = useMemo(() => decisions(spec, fields), [spec, fields]);
	const change = (patch: Fields, mode?: "typing") => save({ ...round, fields: { ...fields, ...patch } }, mode);
	const disabled = !!(busy || status || unavailable || reply.error);
	const locked = !!(sent || pending || busy);
	const concise = inline && !expanded;
	const selection = round.edit ? "Reply" : summary.drafts[0]?.selected || "Reply";
	useLayoutEffect(() => {
		if (!inline || busy || (!sent && !pending) || !focusReply?.()) return;
		// Do not reclaim focus after the person moved into the composer or elsewhere.
		const active = document.activeElement;
		if (active === document.body || dialog.current?.contains(active)) {
			(sent ? receipt.current : retry.current)?.focus({ preventScroll: true });
		}
	}, [inline, busy, sent, pending, focusReply]);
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
	function regenerate() {
		save({ ...round, edit: { text: reply.base, base: reply.base } });
	}
	const conflict = reply.conflict && !locked && (
		<div className={styles.stack}>
			<strong>Your answers changed. Replace your edited reply with these answers?</strong>
			<pre>{reply.base}</pre>
			<div className={styles.actions}>
				<Button hierarchy="secondary" density="compact" onClick={regenerate}>
					Regenerate reply
				</Button>
				<Button
					hierarchy="secondary"
					density="compact"
					onClick={() => save({ ...round, edit: { text: edit!.text, base: reply.base } })}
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
					<span role="status">
						{queued ? "Matching follow-up queued" : "Submitted to Pi"}
						{round.revision ? ` · Revision ${round.revision}` : ""}
					</span>
					<pre>{sent.text}</pre>
					<div className={styles.actions}>
						<Button hierarchy="secondary" density="compact" onClick={() => setInspect(!inspect)}>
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
			<div hidden={!!sent && (concise || !inspect)}>
				<div inert={locked} aria-disabled={locked}>
					{sections(spec, fields).map(({ spec: card, fields: local, prefix }) => {
						const patch = (updates: Fields, mode?: "typing") => change(Object.fromEntries(
							Object.entries(updates).map(([key, value]) => [prefix + key, value]),
						), mode);
						return (
							<section key={prefix} aria-label={prefix ? card.title : undefined} className={styles.stack}>
								{prefix && <strong>{card.title}</strong>}
								{card.context && <p className={styles.context}>{card.context}</p>}
								{card.kind === "plan" && !!(prefix || fields[offersKey]) && (
									<Button hierarchy="secondary" density="compact"
										onClick={() => patch({ "plan.review": includesPlan(card, local) ? "no" : "yes" })}>
										{includesPlan(card, local) ? "Remove plan review from reply" : "Include plan review"}
									</Button>
								)}
								<Editor spec={card} inline={inline} fields={local} change={patch} {...{ library, saveView, flush }} />
							</section>
						);
					})}
				</div>
			</div>
			{!locked && summary.drafts.length > 0 ? (
				<RoundReview title={spec.title} inline={inline} {...{ summary, round, reply, disabled, save, flush, submit, unavailable }}>
					{conflict}
				</RoundReview>
			) : !sent && (
				<div className={styles.footer}>
					{pending && !busy && (
						<div role="status" ref={retry} tabIndex={inline ? -1 : undefined}>
							Delivery unconfirmed. {inline ? "" : "Check the conversation. "}Retry reuses the same request.
						</div>
					)}
					{!locked && editing && (
						<label>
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
					{(reply.error || unavailable) && <span>{reply.error || unavailable}</span>}
					<div className={styles.actions}>
						<Button hierarchy="primary" density="compact" disabled={disabled} onClick={(event) => submit(event.currentTarget)}>
							{busy ? "Sending…" : pending ? "Retry" : round.revision ? "Submit revision" : "Submit"}
						</Button>
						{!locked && (
							<Button hierarchy="secondary" density="compact" onClick={() => setEditing(!editing)}>
								{editing ? "Show preview" : "Edit & submit"}
							</Button>
						)}
					</div>
					{!unavailable && <small>Replies go to this conversation. No action is authorized.</small>}
				</div>
			)}
			{status && <div role="status">{status}</div>}
		</dialog>
	);
}
