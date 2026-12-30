import { useState } from "react";
import { Button, Radio, SelectionControlAndLabel, TextArea } from "@earendil-works/elanor-react";
import { deferrals, questionDraft, roundNoteKey } from "./decision.ts";
import type { Decision, EditorProps } from "./types.ts";
import styles from "./decision.module.css";

type Option = { label: string; detail?: string; recommended?: boolean; reason?: string; confirmDefault?: () => void };

function Choice({ label, detail, recommended, reason, confirmDefault }: Option) {
	return (
		<SelectionControlAndLabel
			// A checked radio fires no change event. Label, pointer and Space
			// activations all reach the radio's native input as a click.
			onClickCapture={(event) => {
				if (event.target instanceof HTMLInputElement) confirmDefault?.();
			}}
			control={
				<Radio.Root value={label}>
					<Radio.Indicator />
				</Radio.Root>
			}
		>
			{label}
			{recommended && <span className={styles.recommended}> · Recommended</span>}
			{detail && <span className={styles.detail}>{detail}</span>}
			{recommended && reason && <span className={styles.detail}>{reason}</span>}
		</SelectionControlAndLabel>
	);
}

function OptionalNote({ id, value, save, flush }: { id?: string; value?: string; save: (value: string) => void; flush?: () => void }) {
	const [opened, open] = useState(false);
	if (!opened && value === undefined) {
		return (
			<div>
				<Button
					hierarchy="tertiary"
					density="compact"
					aria-label={id ? `Add note for ${id}` : "Add overall note"}
					onClick={() => open(true)}
				>
					{id ? "Add note" : "Add overall note"}
				</Button>
			</div>
		);
	}
	return (
		<TextArea
			rows={2}
			maxLength={2000}
			autoFocus={opened}
			aria-label={id ? `Note for ${id}` : "Overall note"}
			placeholder={id ? "Optional note" : "Overall note (optional)"}
			value={value ?? ""}
			onValueChange={save}
			onBlur={flush}
		/>
	);
}

export function DecisionEditor({ spec, fields, change, flush, inline }: EditorProps<Decision> & { inline?: boolean }) {
	return (
		<div className={styles.round}>
			{!!spec.history?.length && (
				<details className={styles.history}>
					<summary>Confirmed decisions ({spec.history.length})</summary>
					<ul>
						{spec.history.map((entry, i) => (
							<li key={i}>{entry}</li>
						))}
					</ul>
				</details>
			)}
			{spec.questions.map((q) => {
				const { choiceKey, noteKey, selected, note } = questionDraft(q, fields);
				return (
					<div key={q.id} className={styles.question}>
						<strong data-round-question="" tabIndex={-1}>
							{inline ? q.prompt : `${q.id} · ${q.prompt}`}
						</strong>
						{q.context && <div className={styles.detail}>{q.context}</div>}
						{!q.recommended && q.reason && <div className={styles.detail}>{q.reason}</div>}
						{q.sensitive && (
							<div className={styles.warning}>
								{q.intent === "implementation"
									? "Choose explicitly. This selects an approach without expanding the task’s authorization."
									: "Choose explicitly. This is a discussion reply, not permission to act."}
							</div>
						)}
						<Radio.Group
							aria-label={`${q.id}: ${q.prompt}`}
							value={selected}
							onValueChange={(value) => change({ [choiceKey]: value })}
						>
							<div className={inline ? styles.inlineChoices : q.reason || q.options.some((o) => o.detail) ? styles.comparison : styles.row}>
								{q.options.map(({ label, detail }) => (
									<Choice
										key={label}
										label={label}
										detail={detail}
										recommended={label === q.recommended}
										reason={q.reason}
										confirmDefault={
											selected === label && fields[choiceKey] === undefined
												? () => change({ [choiceKey]: label })
												: undefined
										}
									/>
								))}
								{inline && deferrals.map((label) => <Choice key={label} label={label} />)}
							</div>
							{!inline && <div className={styles.row}>
								{deferrals.map((label) => <Choice key={label} label={label} />)}
							</div>}
						</Radio.Group>
						<OptionalNote
							id={q.id}
							value={Object.hasOwn(fields, noteKey) ? note : undefined}
							save={(value) => change({ [noteKey]: value }, "typing")}
							flush={flush}
						/>
					</div>
				);
			})}
			{(!inline || fields[roundNoteKey] !== undefined) && (
				<OptionalNote value={fields[roundNoteKey]} save={(value) => change({ [roundNoteKey]: value }, "typing")} flush={flush} />
			)}
		</div>
	);
}
