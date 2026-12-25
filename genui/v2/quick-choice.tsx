import { Button } from "@earendil-works/elanor-react";
import type { Decision } from "./types.ts";
import styles from "./quick-choice.module.css";

type Props = {
	title: string;
	question: Decision["questions"][number];
	busy: boolean;
	status: string;
	send: (choice: string, trigger: HTMLElement) => void;
	addNote: () => void;
	defer?: () => void;
};

export function QuickChoice({ title, question: q, busy, status, send, addNote, defer }: Props) {
	return (
		<div role="group" aria-label={q.prompt} className={styles.quick}>
			<strong>{q.prompt}</strong>
			{(q.recommended || q.reason) && (
				<span>
					{q.recommended && `Recommended: ${q.recommended}`}
					{q.recommended && q.reason && " · "}
					{q.reason}
				</span>
			)}
			<span>
				Reply to Pi · {title} · {q.id}
			</span>
			<div className={styles.actions}>
				{q.options.map(({ label }) => (
					<Button key={label} hierarchy="secondary" disabled={busy || !!status} onClick={(event) => send(label, event.currentTarget)}>
						Send {label}
					</Button>
				))}
			</div>
			<div className={styles.actions}>
				<Button hierarchy="tertiary" disabled={busy} onClick={addNote}>
					Add note
				</Button>
				{defer && <Button hierarchy="tertiary" disabled={busy} onClick={defer}>Decide later</Button>}
			</div>
			{(busy || status) && <span role="status">{busy ? "Sending…" : status}</span>}
		</div>
	);
}
