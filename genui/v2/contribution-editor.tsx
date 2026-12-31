import { Button, TextArea } from "@earendil-works/elanor-react";
import { useState, type ReactNode } from "react";
import { contributions, labelled, saveContributions, type Contribution } from "./contributions.ts";
import type { Answer, EditorProps } from "./types.ts";
import styles from "./panel.module.css";

export type ReviewProps<T> = Pick<EditorProps<Answer>, "fields" | "change" | "flush"> & { section: T };

type Props = ReviewProps<Answer["sections"][number]> & {
	children: (include: (entry: Contribution, label: string) => ReactNode) => ReactNode;
};

export function Contributions({ section, fields, change, flush, children }: Props) {
	const items = contributions(section, fields);
	const [proposal, propose] = useState<Contribution>();
	function save(next: Contribution[], mode?: "typing") {
		propose(undefined);
		change(saveContributions(section, next), mode);
	}
	function note(entry: Contribution, value: string, mode?: "typing") {
		save(items.map((c) => (c === entry ? { ...entry, note: value } : c)), mode);
	}
	function include(entry: Contribution, label: string) {
		const matches = items.filter((c) => c.item.normalize() === entry.item.normalize());
		return (
			<Button
				hierarchy="secondary"
				density="compact"
				disabled={!!proposal || matches.some((c) => c.text === entry.text)}
				onClick={() => (matches.length ? propose(entry) : save([...items, entry]))}
			>
				{label}
			</Button>
		);
	}
	return (
		<>
			{children(include)}
			{labelled(items).map(({ entry, label }) => (
				<div className={styles.actions} key={JSON.stringify([entry.item, entry.text])} role="group" aria-label={label}>
					<small>Included: {label}</small>
					<Button
						hierarchy="secondary"
						density="compact"
						disabled={!!proposal}
						onClick={() => save(items.filter((c) => c !== entry))}
					>
						{section.kind === "estimate" ? "Remove estimate" : "Remove context"}
					</Button>
					{section.kind !== "estimate" &&
						(entry.note === undefined ? (
							<Button hierarchy="secondary" density="compact" disabled={!!proposal} onClick={() => note(entry, "")}>
								Add note on {entry.item}
							</Button>
						) : (
							<TextArea
								rows={2}
								aria-label={`Note on ${entry.item}`}
								maxLength={2000}
								disabled={!!proposal}
								value={entry.note}
								onValueChange={(value) => note(entry, value, "typing")}
								onBlur={flush}
							/>
						))}
				</div>
			))}
			{proposal && (
				<div className={styles.stack}>
					<span role="status">This item is already included. Replace its values and notes with {proposal.text}?</span>
					<div className={styles.actions}>
						<Button
							hierarchy="secondary"
							density="compact"
							onClick={() => save([...items.filter((c) => c.item.normalize() !== proposal.item.normalize()), proposal])}
						>
							Replace
						</Button>
						<Button hierarchy="secondary" density="compact" onClick={() => save([...items, proposal])}>
							Keep both
						</Button>
						<Button hierarchy="secondary" density="compact" onClick={() => propose(undefined)}>
							Cancel
						</Button>
					</div>
				</div>
			)}
		</>
	);
}
