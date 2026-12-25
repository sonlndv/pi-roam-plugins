import { Button } from "@earendil-works/elanor-react";
import { useState } from "react";
import { Contributions, type ReviewProps } from "./contribution-editor.tsx";
import { Evidence } from "./review-editors.tsx";
import type { ItemReview } from "./types.ts";
import styles from "./panel.module.css";

// Opt in one step or finding at a time. Never serialize a whole Plan review,
// assume its default inclusions, or copy citations into a challenge.
export function ItemEditor({ section, ...props }: ReviewProps<ItemReview>) {
	const [sorted, setSorted] = useState(false);
	const { title } = section;
	const kind = section.kind === "plan" ? "steps" : "findings";
	const rows = section.kind === "plan" ? [...section.steps] : [...section.findings];
	if (sorted) rows.sort((a, b) => a.id.localeCompare(b.id));
	return (
		<section className={styles.stack} aria-label={title}>
			<strong>{title}</strong>
			{rows.length > 1 && (
				<Button hierarchy="secondary" density="compact" onClick={() => setSorted(!sorted)}>
					{sorted ? "Original order" : `Sort ${kind} by ID`}
				</Button>
			)}
			<Contributions section={section} {...props}>
				{(include) => (
					<div className={styles.stack} role="group" aria-label={`${title} ${kind}`}>
						{rows.map((row) => {
							const item = row.id;
							return "claim" in row ? (
								<div key={item}>
									<Evidence finding={row} />
									{include({ item, text: `Finding challenge · ${title} · ${item}: ${row.claim}` }, `Challenge ${item}`)}
								</div>
							) : (
								<div key={item}>
									<strong>
										{item}: {row.title}
									</strong>
									{row.detail && <div>{row.detail}</div>}
									{!!row.dependsOn?.length && <div>Requires: {row.dependsOn.join(", ")}</div>}
									{include(
										{ item, text: `Plan review (proposal only) · ${title} · ${item}: ${row.title}`, note: "" },
										`Comment on ${item}`,
									)}
								</div>
							);
						})}
					</div>
				)}
			</Contributions>
		</section>
	);
}
