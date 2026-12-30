import { observeHeading } from "./heading.ts";
import styles from "./matrix.module.css";
import type { Matrix } from "./types.ts";

export function MatrixEvidence({ matrix }: { matrix: Matrix }) {
	const { title, columns, rows, caveat } = matrix;
	return (
		<section aria-label={title} className={styles.matrix}>
			<strong>{title}</strong>
			{rows.filter((row) => row.decisive).map(({ criterion, values }) => (
				<div className={styles.difference} key={criterion}>
					<strong>{criterion}</strong>
					{columns.map((column, i) => <div key={column}>{column}: {values[i] ?? "Unknown"}</div>)}
				</div>
			))}
			{caveat && <div><strong>Caveat:</strong> {caveat}</div>}
			<details>
				<summary>Full comparison · {rows.length} {rows.length === 1 ? "criterion" : "criteria"}</summary>
				<div ref={observeHeading} data-pin-heading="" className={styles.scroll} role="region" aria-label={`Full comparison: ${title}`} tabIndex={0}>
					<table aria-label={title}>
						<thead>
							<tr>
								<th scope="col">Criterion</th>
								{columns.map((column) => <th key={column} scope="col">{column}</th>)}
							</tr>
						</thead>
						<tbody>
							{rows.map(({ criterion, values }) => (
								<tr key={criterion}>
									<th scope="row">{criterion}</th>
									{columns.map((column, i) => (
										<td key={column}>
											<span className={styles.cellContext} aria-hidden="true">{column}<br />{criterion}</span>
											{values[i] ?? "Unknown"}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</details>
		</section>
	);
}
