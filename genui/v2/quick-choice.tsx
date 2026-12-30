import { Button } from "@earendil-works/elanor-react";
import { deferrals, questionDraft } from "./decision.ts";
import type { Decision, Fields } from "./types.ts";
import styles from "./quick-choice.module.css";

type Props = {
	title: string;
	question: Decision["questions"][number];
	busy: boolean;
	status: string;
	send: (choice: string, trigger: HTMLElement) => void;
	startDraft: (fields: Fields) => void;
};

export function QuickChoice({ title, question: q, busy, status, send, startDraft }: Props) {
	const { choiceKey, noteKey } = questionDraft(q, {});
	return (
		<div role="group" aria-label={q.prompt} className={styles.quick}>
			<strong>{q.prompt}</strong>
			{(q.recommended || q.reason) && (
				<span>
					{q.recommended && `Recommended: ${q.recommended}`}
					{q.recommended && q.reason && ". "}
					{q.reason}
				</span>
			)}
			<span>
				Reply to Pi: {title} ({q.id})
			</span>
			<div className={styles.actions}>
				{q.options.map(({ label }) => (
					<Button key={label} hierarchy="secondary" disabled={busy || !!status} onClick={(event) => send(label, event.currentTarget)}>
						Send {label}
					</Button>
				))}
			</div>
			<div className={styles.actions}>
				<Button hierarchy="tertiary" disabled={busy} onClick={() => startDraft({ [noteKey]: "" })}>
					Add note
				</Button>
				<Button hierarchy="tertiary" disabled={busy} onClick={() => startDraft({ [choiceKey]: deferrals[0] })}>
					{deferrals[0]}
				</Button>
			</div>
			{(busy || status) && <span role="status">{busy ? "Sending…" : status}</span>}
		</div>
	);
}
