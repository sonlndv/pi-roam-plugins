import { Checkbox, SelectionControlAndLabel, TextArea } from "@earendil-works/elanor-react";
import { evidence, planRows, requests, secureLink } from "./reviews.ts";
import type { EditorProps, Plan, Research, Step } from "./types.ts";
import styles from "./reviews.module.css";

function Toggle({ label, checked, set }: { label: string; checked: boolean; set: (value: boolean) => void }) {
	return (
		<SelectionControlAndLabel
			className={styles.toggle}
			control={
				<Checkbox.Root checked={checked} onCheckedChange={set}>
					<Checkbox.Indicator />
				</Checkbox.Root>
			}
		>
			{label}
		</SelectionControlAndLabel>
	);
}

function Note({ label, value, set, flush }: { label: string; value: string; set: (text: string) => void; flush?: () => void }) {
	return (
		<label className={styles.field}>
			{label}
			<TextArea rows={2} maxLength={2000} value={value} onValueChange={set} onBlur={flush} />
		</label>
	);
}

function Proposal({ step, prefix }: { step: Step; prefix: string }) {
	return (
		<div className={styles.original}>
			<strong>
				{prefix}
				{step.id}: {step.title}
			</strong>
			{step.detail && <div>{step.detail}</div>}
			{!!step.dependsOn?.length && <div>Requires: {step.dependsOn.join(", ")}</div>}
		</div>
	);
}

export function PlanEditor({ spec, fields = {}, change, flush }: EditorProps<Plan> | { spec: Plan; fields?: never; change?: never; flush?: never }) {
	const rows = planRows(spec, fields);
	const removed = spec.previous?.filter((old) => !rows.some((row) => row.step.id === old.id));
	const unchanged = rows.filter((row) => row.status === "Unchanged");
	const visible = rows.filter((row) => row.status !== "Unchanged");

	function controls(row: (typeof rows)[number]) {
		const { step, include, description, edited, note, conflict, targets, checked } = row;
		if (!change) return step.detail && <div className={styles.original}>{step.detail}</div>;
		const { id } = step;
		// Recheck this branch, not unrelated choices or comments.
		const update = (key: string, value: string, mode?: "typing") => {
			const patch: Record<string, string> = { [key]: value };
			for (const other of rows) {
				if (other.checked && (other === row || other.affected.has(id)))
					patch[`plan.checked.${other.step.id}`] = "no";
			}
			change(patch, mode);
		};
		return (
			<>
				<Toggle
					label={`Include ${id}`}
					checked={include}
					set={(yes) => update(`plan.include.${id}`, yes ? "yes" : "no")}
				/>
				{edited && <div className={styles.original}>Proposed: {step.detail || "No description"}</div>}
				<Note
					label={`Description for ${id}`}
					value={description}
					set={(value) => update(`plan.edit.${id}`, value, "typing")}
					flush={flush}
				/>
				{edited && !include && <div>Excluded step: this description edit stays in your draft.</div>}
				{conflict && <div className={styles.warning}>{conflict}</div>}
				{include && targets && (
					<Toggle
						label={`This change still works for ${targets}`}
						checked={checked}
						set={(yes) => change({ [`plan.checked.${id}`]: yes ? "yes" : "no" })}
					/>
				)}
				<Note
					label={`Note on ${id}`}
					value={note}
					set={(value) => change({ [`plan.note.${id}`]: value }, "typing")}
					flush={flush}
				/>
			</>
		);
	}

	function stepEditor(row: (typeof rows)[number]) {
		const { step, previous, status, moved } = row;
		const { id, title } = step;
		return (
			<section key={id} className={styles.item} aria-label={`${id}: ${title}`}>
				<strong>
					{status && `${status} · `}
					{id}: {title}
				</strong>
				{moved && previous && spec.previous && (
					<div>
						Position {spec.previous.indexOf(previous) + 1} → {spec.steps.indexOf(step) + 1}
					</div>
				)}
				{status === "Changed" && previous && <Proposal step={previous} prefix="Previously: " />}
				{!!step.dependsOn?.length && <div>Requires: {step.dependsOn.join(", ")}</div>}
				{controls(row)}
			</section>
		);
	}

	return (
		<div className={styles.review}>
			{change && <div>Suggest changes to the plan. Sending a review does not run any steps.</div>}
			{!!spec.unresolved?.length && (
				<div className={styles.warning}>
					Open comments
					<ul>
						{spec.unresolved.map((text, index) => (
							<li key={index}>{text}</li>
						))}
					</ul>
				</div>
			)}
			{removed?.map((step) => (
				<Proposal key={step.id} step={step} prefix="Removed · " />
			))}
			{visible.map(stepEditor)}
			{!!unchanged.length && (
				<details>
					<summary>Unchanged steps ({unchanged.length})</summary>
					{unchanged.map(stepEditor)}
				</details>
			)}
			{spec.previous && (
				<details>
					<summary>Previous proposal</summary>
					{spec.previous.map((step) => (
						<Proposal key={step.id} step={step} prefix="" />
					))}
				</details>
			)}
			{change && (
				<Note
					label="Overall note"
					value={fields["plan.note"] ?? ""}
					set={(value) => change({ "plan.note": value }, "typing")}
					flush={flush}
				/>
			)}
		</div>
	);
}

type Finding = Research["findings"][number];

export function Evidence({ finding }: { finding: Finding }) {
	return (
		<>
			<strong>
				{finding.id}: {finding.claim}
			</strong>
			<div>
				<strong>{evidence[finding.basis]}</strong> · {finding.explanation}
			</div>
			{finding.sources.length ? (
				<details>
					<summary>Sources ({finding.sources.length})</summary>
					<ul>
						{finding.sources.map(({ title, date, note, url }, index) => (
							<li key={index}>
								{title}
								{date && ` · ${date}`}
								{note && <div>{note}</div>}
								{url && secureLink(url) && (
									<a target="_blank" rel="noopener noreferrer" href={url}>
										{url}
									</a>
								)}
							</li>
						))}
					</ul>
				</details>
			) : (
				<div className={styles.original}>No sources supplied</div>
			)}
		</>
	);
}

export function ResearchEditor({ spec, fields, change, flush }: EditorProps<Research>) {
	const comparison = spec.findings.filter(({ id }) => fields[`research.compare.${id}`] === "yes");
	function toggle(id: string, action: string, label: string) {
		const key = `research.${action}.${id}`;
		return (
			<Toggle
				key={key}
				label={label}
				checked={fields[key] === "yes"}
				set={(yes) => change({ [key]: yes ? "yes" : "no" })}
			/>
		);
	}
	return (
		<div className={styles.review}>
			{spec.findings.map((finding) => (
				<section key={finding.id} className={styles.item} aria-label={finding.claim}>
					<Evidence finding={finding} />
					<div className={styles.actions}>
						{requests.map(([key, label]) => toggle(finding.id, key, label))}
						{spec.findings.length > 1 && toggle(finding.id, "compare", "Compare")}
					</div>
					<Note
						label={`Follow-up question for ${finding.id}`}
						value={fields[`research.question.${finding.id}`] ?? ""}
						set={(value) => change({ [`research.question.${finding.id}`]: value }, "typing")}
						flush={flush}
					/>
				</section>
			))}
			{comparison.length >= 2 && (
				<section className={styles.item}>
					<strong>Comparison</strong>
					<div className={styles.comparison}>
						{comparison.map((finding) => (
							<div className={styles.item} key={finding.id}>
								<Evidence finding={finding} />
							</div>
						))}
					</div>
				</section>
			)}
		</div>
	);
}
