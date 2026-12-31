import { observeHeading } from "./heading.ts";
import { useAnalysisSource } from "./analysis-local.ts";
import { compareSnapshots } from "./analysis-source.ts";
import { Button, Input, TextArea } from "@earendil-works/elanor-react";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import { describeView, explore, includeContext, initialView, noContext, type View } from "./analysis.ts";
import { confirmView, editView, instruction, prepareView, readView, undoView } from "./analysis-view.ts";
import type { Analysis, Cell, EditorProps, Fields, ValueReview } from "./types.ts";
import styles from "./analysis.module.css";

type Props = EditorProps<Analysis>;
type Model = ReturnType<typeof explore>;
type Actions = { apply: (next: View) => boolean; report: (message: string) => void };
const display = (cell: Cell) => (cell === null ? "—" : cell === "" ? '""' : String(cell));
const explain = (error: unknown) => (error instanceof Error ? error.message : "Unable to update the analysis.");

function Action(props: ComponentProps<typeof Button>) {
	return <Button density="compact" hierarchy="secondary" {...props} />;
}

export function Pages({
	start,
	count,
	size,
	move,
}: {
	start: number;
	count: number;
	size: number;
	move: (n: number) => void;
}) {
	if (count <= size) return null;
	return (
		<div className={styles.row}>
			<Action disabled={!start} onClick={() => move(start - size)}>
				Previous
			</Action>
			<span>
				{start + 1}–{Math.min(count, start + size)} of {count}
			</span>
			<Action disabled={start + size >= count} onClick={() => move(start + size)}>
				Next
			</Action>
		</div>
	);
}

export function OriginalAnalysis({ spec }: { spec: Analysis | ValueReview }) {
	const [start, move] = useState(0);
	const columns = "itemColumn" in spec ? [spec.itemColumn, spec.valueColumn] : spec.columns;
	const indices = columns.map(name => spec.columns.indexOf(name));
	return (
		<details>
			<summary>
				{spec.sourceKind === "illustration" ? "Illustration" : "Supplied snapshot"}
				{spec.source && ` · ${spec.source}`}{spec.asOf && ` · ${spec.asOf}`}
			</summary>
			<div ref={observeHeading} className={styles.scroll} tabIndex={0} role="region" aria-label={spec.title}>
				<table>
					<thead><tr>{columns.map(name => <th key={name} scope="col">{name}</th>)}</tr></thead>
					<tbody>
						{spec.rows.slice(start, start + 12).map((row, i) => (
							<tr key={i}>{indices.map(index => <td key={index}>{display(row[index])}</td>)}</tr>
						))}
					</tbody>
				</table>
			</div>
			<Pages start={start} count={spec.rows.length} move={move} size={12} />
		</details>
	);
}

function usePage(count: number, size: number) {
	const [offset, move] = useState(0);
	const last = Math.floor(Math.max(0, count - 1) / size) * size;
	if (offset > last) move(last);
	return [Math.min(offset, last), move] as const;
}

function Results({
	data,
	view,
	model,
	selected,
	toggle,
}: {
	data: Analysis;
	view: View;
	model: Model;
	selected: number[];
	toggle: (index: number) => void;
}) {
	const [focus, setFocus] = useState<Cell>();
	const [first, page] = usePage(model.groups.length, 8);
	const group = data.columns.indexOf(view.group);
	const rows = group < 0 || focus === undefined ? model.rows : model.rows.filter((r) => r.cells[group] === focus);
	const [start, move] = usePage(rows.length, 12);
	if (focus !== undefined && !rows.length) setFocus(undefined);
	// Only bar geometry is approximate. Render the original exact text throughout.
	const values = model.groups.map((g) => Number(g.value));
	const scale = Math.max(0, ...values.map(Math.abs)) || 1;
	const signed = values.some((v) => v < 0);
	return (
		<>
			<div className={styles.row}>
				<strong className={typeof model.total === "string" && model.total.length > 14 ? styles.longAmount : styles.total}>
					{display(model.total)}
				</strong>
				<span>
					{model.rows.length} of {data.rows.length} records
				</span>
				{view.op !== "count" && !!model.missing && (
					<span>{model.missing} {view.op === "money" ? "missing" : "non-numeric or missing"} · omitted</span>
				)}
				{!!model.invalidAmounts && (
					<span role="alert">
						{model.invalidAmounts} invalid amount{model.invalidAmounts === 1 ? "" : "s"} · affected totals withheld.
						Use decimal amounts with at most two places. Supply large amounts as text.
					</span>
				)}
			</div>
			{!!model.groups.length && (
				<div className={styles.stack} role="group" aria-label="Pivot chart. Select a group to inspect records.">
					{model.groups.slice(first, first + 8).map(({ label, value, count }, i) => {
						const width = (Math.abs(values[first + i]) / scale) * (signed ? 50 : 100);
						return (
							<button
								type="button"
								key={JSON.stringify(label)}
								disabled={group < 0}
								className={styles.bar}
								aria-pressed={focus === label}
								onClick={() => {
									setFocus(focus === label ? undefined : label);
									move(0);
								}}
							>
								<span>
									{display(label)} <small>({count})</small>
								</span>
								<span className={styles.track} aria-hidden="true">
									<span
										style={{
											width: `${width}%`,
											left: `${(signed ? 50 : 0) - (values[first + i] < 0 ? width : 0)}%`,
										}}
									/>
								</span>
								<b className={typeof value === "string" && value.length > 14 ? styles.longBarAmount : undefined}>{display(value)}</b>
							</button>
						);
					})}
					{model.pivot === null && (
						<span role="alert">More than 40 distinct pivot columns. Filter records or choose another field.</span>
					)}
					{model.pivot && (
						<div ref={observeHeading} className={styles.scroll} tabIndex={0} role="region" aria-label="Pivot table">
							<table>
								<thead>
									<tr>
										<th>
											{view.group || "Group"} / {view.split}
										</th>
										{model.pivot.columns.map((c, i) => (
											<th key={i}>{display(c)}</th>
										))}
										<th>Overall</th>
									</tr>
								</thead>
								<tbody>
									{model.pivot.cells.slice(first, first + 8).map((cells, i) => (
										<tr key={i}>
											<th>{display(model.groups[first + i].label)}</th>
											{cells.map((c, j) => (
												<td key={j}>{display(c)}</td>
											))}
											<td>{display(model.groups[first + i].value)}</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
					<Pages start={first} count={model.groups.length} size={8} move={page} />
				</div>
			)}
			{focus !== undefined && (
				<div className={styles.row}>
					{view.group}: {display(focus)} · {rows.length} records
					<Action
						onClick={() => {
							setFocus(undefined);
							move(0);
						}}
					>
						Show all matches
					</Action>
				</div>
			)}
			{rows.length === 0 ? (
				<span>No matching records.</span>
			) : (
				<>
					<div ref={observeHeading} className={styles.scroll} tabIndex={0} role="region" aria-label="Exact records">
						<table>
							<thead>
								<tr>
									<th>Include</th>
									{data.columns.map((c) => (
										<th key={c}>{c}</th>
									))}
									{view.formula && <th>Result</th>}
								</tr>
							</thead>
							<tbody>
								{rows.slice(start, start + 12).map(({ index, cells, value }) => (
									<tr key={JSON.stringify([index, cells])}>
										<td>
											<label>
												<input
													type="checkbox"
													checked={selected.includes(index)}
													aria-label={`Include record ${index + 1} in Ask Pi`}
													onChange={() => toggle(index)}
												/>{" "}
												#{index + 1}
											</label>
										</td>
										{cells.map((c, i) => (
											<td key={i}>{display(c)}</td>
										))}
										{view.formula && <td>{display(value)}</td>}
									</tr>
								))}
							</tbody>
						</table>
					</div>
					<Pages start={start} count={rows.length} size={12} move={move} />
				</>
			)}
		</>
	);
}

function selectedRows(data: Analysis, view: View, fields: Fields) {
	if (!fields["analysis:context"]) return [];
	try {
		const indices: number[] = JSON.parse(fields["analysis:selected"]);
		if (
			Array.isArray(indices) &&
			indices.length <= 10 &&
			indices.every(Number.isInteger) &&
			includeContext(data, view, indices)["analysis:context"] === fields["analysis:context"]
		)
			return indices;
	} catch {
		/* A frozen selection may belong to an earlier dataset. */
	}
	return undefined;
}

export function AnalysisEditor({ spec, fields, change, flush, library, saveView }: Props) {
	const [notice, report] = useState("");
	const [restored, setRestored] = useState(0);
	const repair = useRef<HTMLDetailsElement>(null);
	const drafting = !!(fields["analysis:question"]?.trim() || fields["analysis:context"]);
	const source = useAnalysisSource(spec, drafting);
	const { data } = source;
	const state = useMemo(() => {
		try {
			return { view: readView(data, fields), invalid: false };
		} catch {
			return { view: initialView(data), invalid: true };
		}
	}, [data, fields["analysis:view"]]);
	const { view, invalid } = state;
	const model = useMemo(() => explore(data, view), [data, view]);
	const selected = useMemo(
		() => selectedRows(data, view, fields),
		[data, view, fields["analysis:context"], fields["analysis:selected"]],
	);
	function apply(next: View) {
		try {
			const patch = editView(data, fields, next);
			if (patch["analysis:view"]) change(patch);
			report(patch["analysis:view"] ? `Updated: ${describeView(next)}` : "");
			return true;
		} catch (error) {
			report(explain(error));
			return false;
		}
	}
	function restoreView(next: View) {
		if (!apply(next)) return false;
		setRestored(n => n + 1);
		return true;
	}
	function include(indices: number[]) {
		try {
			change(includeContext(data, view, indices));
			report("");
		} catch (error) {
			report(explain(error));
		}
	}
	return (
		<div className={styles.stack}>
			<Sources source={source} drafting={drafting} view={view} />
			{invalid && (
				<>
					<div role="alert">
						These settings do not fit the current columns. Showing default values until you confirm replacements
						or reset.
					</div>
					<details ref={repair}>
						<summary>Check column mapping</summary>
						<Mapping
							key={source.edition}
							saved={fields["analysis:view"]}
							data={data}
							apply={apply}
							report={report}
							cancel={() => {
								if (repair.current) repair.current.open = false;
							}}
						/>
					</details>
					<Action onClick={() => change({ "analysis:view": "", "analysis:undo": "" })}>Reset view</Action>
				</>
			)}
			<div className={styles.row}>
				<span>{describeView(view)}</span>
				{!!fields["analysis:undo"] && (
					<Action
						onClick={() => {
							change(undoView(fields));
							report("Undid the view change.");
						}}
					>
						Undo
					</Action>
				)}
			</div>
			{!invalid && (
				<details>
					<summary>Pivot, filter & calculate</summary>
					<Settings key={`${source.edition}:${restored}`} data={data} view={view} apply={apply} report={report} />
				</details>
			)}
			<details>
				<summary>Private views</summary>
				<Views key={source.edition} data={data} view={view} apply={restoreView} report={report} library={library} saveView={saveView} />
			</details>
			<div role="status">{notice}</div>
			<span className={styles.hint}>
				Select a bar to inspect records. “Include” adds that entire record and view settings to your private
				question draft.
			</span>
			<Results
				key={`${source.edition}:${view.group}`}
				data={data}
				view={view}
				model={model}
				selected={selected ?? []}
				toggle={(index) => {
					if (!selected) return report("Remove the earlier context before adding records.");
					include(selected.includes(index) ? selected.filter((i) => i !== index) : [...selected, index]);
				}}
			/>
			<strong>Ask Pi</strong>
			<div className={styles.row}>
				{fields["analysis:context"] ? (
					<>
						{selected
							? `View and ${selected.length} records included`
							: "Earlier snapshot included · values held fixed"}
						<Action
							onClick={() => {
								change(noContext);
								report("");
							}}
						>
							Remove context
						</Action>
					</>
				) : (
					<>
						No data included
						<Action onClick={() => include([])}>Include view settings</Action>
					</>
				)}
			</div>
			<TextArea
				aria-label="Ask Pi"
				placeholder="What would you like Pi to investigate?"
				rows={2}
				maxLength={2000}
				value={fields["analysis:question"] ?? ""}
				onValueChange={(value) => change({ "analysis:question": value }, "typing")}
				onBlur={flush}
			/>
		</div>
	);
}

// Native selects stay inside the parent dialog's focus boundary.
function Select<T extends string>({
	label,
	value,
	options,
	choose,
	names,
}: {
	label: string;
	value: T;
	options: T[];
	choose: (value: T) => void;
	names?: string[];
}) {
	return (
		<label className={styles.control}>
			{label}
			<select value={value} onChange={(event) => choose(event.target.value as T)}>
				{options.map((option, i) => (
					<option key={option} value={option}>
						{names?.[i] ?? option}
					</option>
				))}
			</select>
		</label>
	);
}

type SettingsProps = Actions & { data: Analysis; view: View };
function Settings({ data, view, apply, report }: SettingsProps) {
	const [draftFormula, setFormula] = useState<string>();
	const [draftFilter, setFilter] = useState<View["filter"]>();
	const [command, setCommand] = useState("");
	const formula = draftFormula ?? view.formula;
	const filter = draftFilter ?? view.filter;
	function restore() {
		setFormula(undefined);
		setFilter(undefined);
		setCommand("");
	}
	function applyFilter(next: View["filter"]) {
		if (apply({ ...view, filter: next })) setFilter(undefined);
	}
	const { columns } = data;
	const optional = ["", ...columns];
	return (
		<div className={styles.stack}>
			<div className={styles.row}>
				<Select
					label="Group by"
					value={view.group}
					options={optional}
					names={["All records", ...columns]}
					choose={(group) => apply({ ...view, group })}
				/>
				<Select
					label="Pivot columns"
					value={view.split ?? ""}
					options={optional}
					names={["None", ...columns]}
					choose={(split) => apply({ ...view, split })}
				/>
				<Select
					label="Aggregate"
					value={view.op}
					options={["sum", "mean", "count", "money"]}
					names={["Sum", "Average", "Count rows", "Money sum (exact)"]}
					choose={(op) => apply({ ...view, op })}
				/>
				<Select
					label="Measure"
					value={view.formula ? "" : view.measure}
					options={view.formula ? optional : columns}
					names={view.formula ? ["Formula", ...columns] : columns}
					choose={(measure) => apply({ ...view, measure, formula: "", op: view.op === "count" ? "sum" : view.op })}
				/>
			</div>
			<div className={styles.row}>
				<Select
					label="Sort by"
					value={view.sort}
					options={optional}
					names={["Original order", ...columns]}
					choose={(sort) => apply({ ...view, sort })}
				/>
				{view.sort && (
					<Action onClick={() => apply({ ...view, desc: !view.desc })}>
						{view.desc ? "Descending ↓" : "Ascending ↑"}
					</Action>
				)}
			</div>
			<div className={styles.row}>
				<Select
					label="Filter"
					value={filter.column}
					options={optional}
					names={["Any column", ...columns]}
					choose={(column) => setFilter({ ...filter, column })}
				/>
				<Select
					label="Match"
					value={filter.mode}
					options={["contains", "exclude", "active"]}
					names={["Contains", "Exclude text", "Exclude cancellations"]}
					choose={(mode) => setFilter({ ...filter, mode })}
				/>
				{filter.mode !== "active" && (
					<div className={styles.control}>
						<Input
							aria-label="Filter text"
							value={filter.text}
							maxLength={200}
							placeholder="Text to match"
							onValueChange={(text) => setFilter({ ...filter, text })}
						/>
					</div>
				)}
				<Action
					disabled={filter.mode === "active" && !filter.column}
					onClick={() => applyFilter(filter.mode === "active" ? { ...filter, text: "" } : filter)}
				>
					Apply filter
				</Action>
				<Action hierarchy="tertiary" onClick={() => applyFilter(initialView(data).filter)}>
					Clear filter
				</Action>
			</div>
			{view.op === "money" ? (
				<span className={styles.hint}>
					Sum one currency in exact cents. Use plain decimals, not symbols or separators.
					Switch to Sum to calculate a formula.
				</span>
			) : (
				<>
					<div className={styles.row}>
						<label className={styles.control}>
							Formula
							<Input
								value={formula}
								spellCheck={false}
								maxLength={256}
								placeholder={`[${view.measure}] * 2`}
								onValueChange={text => setFormula(text === view.formula ? undefined : text)}
							/>
						</label>
						<Action
							onClick={() => {
								if (apply({ ...view, formula: formula.trim(), op: view.op === "count" ? "sum" : view.op }))
									setFormula(undefined);
							}}
						>
							{formula.trim() || !view.formula ? "Calculate" : "Clear formula"}
						</Action>
					</div>
					<span className={styles.hint}>
						Use [Column], numbers, + - * / and parentheses. Missing numbers, division by zero and overflow show as —.
					</span>
				</>
			)}
			<div className={styles.row}>
				<label className={styles.control}>
					Change this view
					<Input
						value={command}
						maxLength={240}
						placeholder={`Group by ${columns[0]}`}
						onValueChange={setCommand}
					/>
				</label>
				<Action
					disabled={!command.trim()}
					onClick={() => {
						try {
							const next = instruction(data, view, command);
							if (apply(next)) {
								setCommand("");
								if (next.filter !== view.filter) setFilter(undefined);
								if (next.formula !== view.formula) setFormula(undefined);
							}
						} catch (error) {
							report(explain(error));
						}
					}}
				>
					Apply change
				</Action>
			</div>
			{(draftFormula !== undefined || draftFilter || command) && (
				<div className={styles.row}>
					<span className={styles.hint}>Only applied settings are saved or included in a reply.</span>
					<Action hierarchy="tertiary" onClick={restore}>Restore applied settings</Action>
				</div>
			)}
			<span className={styles.hint}>
				Local commands: average cost by school across status, group by school and exclude cancellations, calculate
				[Cost] / 2, sort by cost descending, clear filter, reset view. Use your column names.
			</span>
		</div>
	);
}

function Mapping({
	saved,
	data,
	cancel,
	apply,
	report,
}: Actions & { saved: string; data: Analysis; cancel: () => void }) {
	const [choices, setChoices] = useState(new Map<string, string>());
	let prepared: ReturnType<typeof prepareView>;
	try {
		prepared = prepareView(data, saved);
	} catch {
		return <div role="alert">This saved view is unreadable.</div>;
	}
	const { missing, view } = prepared;
	const replacements = new Map(missing.map(({ name, suggestion }) => [name, choices.get(name) ?? suggestion]));
	return (
		<div className={styles.stack}>
			<span>{describeView(view)}</span>
			{!!missing.length && <strong>Missing columns · confirm replacements before reuse</strong>}
			{missing.map(({ name, effects }) => (
				<div key={name} className={styles.row}>
					<Select
						label={`Replace ${name}`}
						options={["", ...data.columns]}
						names={["Choose…", ...data.columns]}
						value={replacements.get(name)!}
						choose={(c) => setChoices(new Map(choices).set(name, c))}
					/>
					<span>Affects: {effects.join(", ")}</span>
				</div>
			))}
			<div className={styles.row}>
				<Action
					disabled={[...replacements.values()].some((c) => !c)}
					onClick={() => {
						try {
							if (apply(confirmView(data, saved, replacements))) cancel();
						} catch (error) {
							report(explain(error));
						}
					}}
				>
					{missing.length ? "Confirm mapping & apply" : "Apply view"}
				</Action>
				<Action hierarchy="tertiary" onClick={cancel}>
					Cancel
				</Action>
			</div>
		</div>
	);
}

function Views({ library, saveView, data, view, apply, report }: SettingsProps & Pick<Props, "library" | "saveView">) {
	const [name, setName] = useState("");
	const [chosen, choose] = useState("");
	const names = Object.keys(library).filter((key) => key.startsWith("analysis:"));
	const key = `analysis:${name.trim()}`;
	const saved = names.includes(chosen) ? library[chosen] : "";
	return (
		<div className={styles.stack}>
			<span className={styles.hint}>
				Only your settings, including filter text, are saved. No rows or file access.
			</span>
			<div className={styles.row}>
				<div className={styles.control}>
					<Input
						aria-label="View name"
						placeholder="View name"
						value={name}
						maxLength={48}
						onValueChange={setName}
					/>
				</div>
				<Action
					disabled={!name.trim() || names.includes(key)}
					onClick={() => {
						saveView(key, JSON.stringify(view));
						setName("");
					}}
				>
					Save view
				</Action>
			</div>
			{names.includes(key) && <span>Use a different name to keep both views.</span>}
			{!!names.length && (
				<div className={styles.row}>
					<Select
						label="Saved views"
						options={["", ...names]}
						value={saved ? chosen : ""}
						names={["Choose…", ...names.map((n) => n.slice("analysis:".length))]}
						choose={choose}
					/>
					{saved && (
						<Action
							hierarchy="tertiary"
							onClick={() => {
								saveView(chosen, null);
								choose("");
							}}
						>
							Delete saved view
						</Action>
					)}
				</div>
			)}
			{saved && (
				<Mapping key={saved} saved={saved} data={data} cancel={() => choose("")} apply={apply} report={report} />
			)}
		</div>
	);
}

export function Sources({
	source,
	drafting,
	view,
}: {
	source: ReturnType<typeof useAnalysisSource>;
	drafting: boolean;
	view: View;
}) {
	const { data, local, opening, paused } = source;
	const next = local?.pending;
	const delta = useMemo(() => next && compareSnapshots(data, next), [data, next]);
	const mode =
		drafting || (local?.file && paused)
			? "Review snapshot"
			: local?.stale
				? "Stale snapshot"
				: local?.file
					? "Live view"
					: "Snapshot";
	const disabled = drafting || opening;
	const monitor = !local && data.purpose === "monitoring";
	const connect = source.canWatch && (
		<Action disabled={disabled} onClick={() => void source.open()}>
			Monitor file · read only
		</Action>
	);
	return (
		<>
			{monitor && (
				<div className={styles.row}>
					<span>
						Live monitoring requested ·{" "}
						{source.canWatch
							? "select a CSV or query result file to start."
							: "unavailable here. Showing supplied values only."}
					</span>
					{connect}
				</div>
			)}
			<details>
				<summary>
					{mode}
					{data.sourceKind === "query"
						? " · Query result"
						: data.sourceKind === "illustration"
							? " · Illustrative"
							: ""}{" "}
					· {data.asOf || "date unknown"}
					{data.source && ` · ${data.source}`}
					{local && (data.sourceKind ? " · Local export" : " · Local CSV")}
				</summary>
				<div className={styles.stack}>
					<span className={styles.hint}>
						Select a UTF-8 CSV with headers or a GenUI query result (.json), up to 1 MiB. Files stay in this
						editor until closed. Only settings and records you include are saved in your private draft.
					</span>
					{drafting && (
						<span>Source fixed while drafting a question. Remove context and clear the question to switch.</span>
					)}
					<div className={styles.row}>
						<label className={styles.control}>
							Open snapshot
							<input
								type="file"
								accept=".csv,.json,text/csv,application/json"
								disabled={disabled}
								onChange={(event) => {
									const file = event.target.files?.[0];
									event.target.value = "";
									if (file) void source.open(file);
								}}
							/>
						</label>
						{!monitor && connect}
						{local && (
							<Action disabled={disabled} onClick={source.reset}>
								Return to supplied snapshot
							</Action>
						)}
					</div>
					<span className={styles.hint}>
						{source.canWatch
							? "Choose Monitor for live checks every 30 seconds. Uploaded copies never refresh."
							: "Uploaded copies never refresh. Read-only monitoring needs local file picker support."}
					</span>
				</div>
			</details>
			{source.problem && <div role="alert">{source.problem} Existing values kept.</div>}
			{(local?.file || local?.stale) && (
				<div className={styles.row}>
					<span className={styles.hint}>Last successful check: {local.checked}</span>
					{local.stale ? (
						<span role="alert">Refresh stopped · {local.stale} Showing the last snapshot.</span>
					) : (
						<>
							<Action disabled={opening} onClick={source.check}>
								Check now
							</Action>
							<Action disabled={disabled || !!next} onClick={source.pause}>
								{paused ? "Resume live" : "Pause for review"}
							</Action>
						</>
					)}
					<Action disabled={opening} onClick={source.disconnect}>
						Keep snapshot & disconnect
					</Action>
				</div>
			)}
			{next && delta && (
				<details>
					<summary>
						Newer data available · reviewing {data.rows.length} records, latest {next.rows.length} · compare
					</summary>
					<div className={styles.stack}>
						{next.source !== data.source && (
							<strong>
								Source changed: {data.source} → {next.source}. Check before switching.
							</strong>
						)}
						{next.asOf && <span>New snapshot: {next.asOf}</span>}
						{delta.schemaChanged ? (
							<span>
								Columns changed. New schema: {next.columns.join(", ")}. Check field mappings before reusing a
								view.
							</span>
						) : (
							<span>
								{delta.added} new and {delta.removed} removed records · {describeView(view)}:{" "}
								{display(explore(data, view).total)} → {display(explore(next, view).total)}
							</span>
						)}
						<Action disabled={disabled || !!local?.stale} onClick={source.adopt}>
							Use newer values
						</Action>
					</div>
				</details>
			)}
		</>
	);
}
