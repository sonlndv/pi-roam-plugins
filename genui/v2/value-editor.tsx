import { Button, Input } from "@earendil-works/elanor-react";
import { useMemo, useState } from "react";
import { Pages, Sources } from "./analysis-editor.tsx";
import { useAnalysisSource } from "./analysis-local.ts";
import { explore, initialView } from "./analysis.ts";
import { Contributions, type ReviewProps } from "./contribution-editor.tsx";
import { validateValues } from "./contributions.ts";
import type { ValueReview } from "./types.ts";
import styles from "./panel.module.css";

export function ValueEditor({ section, ...props }: ReviewProps<ValueReview>) {
	const { title, itemColumn, valueColumn } = section;
	// Source and browsing state are local. Only the two declared cells ever
	// cross into the private Round; refreshing never resolves saved notes again.
	const source = useAnalysisSource(section, false);
	const { data } = source;
	const error = useMemo(() => validateValues(section, data), [section, data]);
	const [filter, setFilter] = useState("");
	const [sort, setSort] = useState(false);
	const [start, move] = useState(0);
	const { rows, view } = useMemo(() => {
		const view = initialView(data);
		view.filter = { column: itemColumn, mode: "contains", text: filter };
		view.group = "";
		view.op = "count";
		if (sort) view.sort = itemColumn;
		return { view, rows: error ? [] : explore(data, view).rows };
	}, [data, error, filter, itemColumn, sort]);
	const page = start >= rows.length ? 0 : start;
	const basis = data.sourceKind === "illustration" ? "Illustration" : "Snapshot";
	return (
		<section className={styles.stack} aria-label={title}>
			<strong>{title}</strong>
			<Sources source={source} view={view} drafting={false} />
			<Contributions section={section} {...props}>
				{(include) =>
					error ? (
						<span role="alert">{error}</span>
					) : (
						<>
							<div className={styles.actions}>
								<Input
									aria-label={`Filter ${title}`}
									placeholder={`Filter by ${itemColumn}`}
									value={filter}
									onValueChange={(value) => {
										setFilter(value);
										move(0);
									}}
								/>
								<Button
									hierarchy="secondary"
									density="compact"
									onClick={() => {
										setSort(!sort);
										move(0);
									}}
								>
									{sort ? "Original order" : `Sort by ${itemColumn}`}
								</Button>
							</div>
							<div className={styles.stack} role="group" aria-label={`${title} records`}>
								{!rows.length && "No matching records."}
								{rows.slice(page, page + 8).map(({ cells }) => {
									const item = String(cells[data.columns.indexOf(itemColumn)]);
									const value = cells[data.columns.indexOf(valueColumn)] ?? "Unknown";
									const label = `${item} · ${valueColumn}: ${value}`;
									return (
										<div key={item} className={styles.actions}>
											<span>{label}</span>
											{include({ item, text: `${basis} · ${title} · ${label}` }, `Include ${item}`)}
										</div>
									);
								})}
								<Pages start={page} count={rows.length} move={move} size={8} />
							</div>
						</>
					)
				}
			</Contributions>
		</section>
	);
}
