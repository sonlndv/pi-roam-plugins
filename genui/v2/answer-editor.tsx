import { MatrixEvidence } from "./matrix-evidence.tsx";
import { Chart } from "./evidence-charts.tsx";
import { Input } from "@earendil-works/elanor-react";
import { answerDraft, dollars, estimateDraft } from "./answer.ts";
import { ItemEditor } from "./item-editor.tsx";
import { ValueEditor } from "./value-editor.tsx";
import { Contributions } from "./contribution-editor.tsx";
import { DecisionEditor } from "./decision-editor.tsx";
import type { Answer, Comparison, EditorProps, Estimate, Fields } from "./types.ts";
import styles from "./panel.module.css";

export function ComparisonEvidence({ spec, section, fields = {} }: { spec: Answer; section: Comparison; fields?: Fields }) {
	const linked = spec.sections.find((s): s is Estimate => s.kind === "estimate" && s.id === section.estimate)!;
	const { total } = estimateDraft(linked, fields);
	return (
		<section aria-label={section.title} aria-live="polite">
			<strong>{section.title}</strong>
			<div>{linked.title}: {total === undefined ? "Unknown" : dollars(total)}</div>
			<div>{section.fixedLabel}: {dollars(section.fixed)} (fixed)</div>
		</section>
	);
}

export function AnswerEditor({ spec, ...props }: EditorProps<Answer>) {
	const { fields, change, flush } = props;
	const draft = answerDraft(spec, fields);
	const canPair = spec.questions.length === 1 && !spec.history?.length && !spec.charts?.length &&
		spec.sections.every((s) => s.kind === "estimate" || s.kind === "comparison");
	const evidence = (
		<div className={styles.stack}>
			{spec.sections.map((section) => {
				if (section.kind === "matrix") return <MatrixEvidence key={section.id} matrix={section} />;
				if (section.kind === "plan" || section.kind === "research") {
					return <ItemEditor key={section.id} section={section} {...{ fields, change, flush }} />;
				}
				if (section.kind === "analysis") {
					return <ValueEditor key={section.id} section={section} {...{ fields, change, flush }} />;
				}
				if (section.kind === "comparison") {
					return <ComparisonEvidence key={section.id} spec={spec} section={section} fields={fields} />;
				}
				const { raw, quantityKey, formula } = estimateDraft(section, fields);
				const label = `Quantity (${section.unit})`;
				return (
					<section key={section.id} className={styles.stack} aria-label={section.title}>
						<strong>{section.title}</strong>
						<label>
							{label}
							<Input
								aria-label={label}
								value={raw}
								inputMode="numeric"
								maxLength={32}
								onValueChange={(value) => change(answerDraft(spec, { ...fields, [quantityKey]: value }).fields, "typing")}
								onBlur={flush}
							/>
						</label>
						<Contributions section={section} fields={fields} change={change}>
							{(include) => (
								<div className={styles.actions}>
									<span>{formula ?? `Enter a whole number from 0 to 1,000,000 at ${dollars(section.rate)} each.`}</span>
									{formula &&
										include({ item: section.id, text: `Estimate · ${section.title}: ${formula}` }, "Include estimate")}
								</div>
							)}
						</Contributions>
					</section>
				);
			})}
			{spec.charts?.map((chart) => <Chart key={chart.id} chart={chart} />)}
		</div>
	);
	return (
		<div className={styles.stack}>
			<small>
				{spec.sections.some((s) => s.kind === "estimate") && "Estimates are illustrative. "}
				Only context you include enters your reply.
			</small>
			<div className={canPair ? styles.estimateDecision : styles.stack}>
				{evidence}
				<DecisionEditor {...props} spec={draft.decision} fields={draft.fields} />
			</div>
		</div>
	);
}
