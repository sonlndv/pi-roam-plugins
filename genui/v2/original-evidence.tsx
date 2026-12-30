import { answerDraft, dollars, estimateDraft } from "./answer.ts";
import { ComparisonEvidence } from "./answer-editor.tsx";
import { OriginalAnalysis } from "./analysis-editor.tsx";
import { Chart } from "./evidence-charts.tsx";
import { MatrixEvidence } from "./matrix-evidence.tsx";
import { Evidence, PlanEditor } from "./review-editors.tsx";
import type { Answer, Spec } from "./types.ts";
import styles from "./reviews.module.css";

function OriginalSection({ spec, section }: { spec: Answer; section: Answer["sections"][number] }) {
	if (section.kind === "matrix") return <MatrixEvidence matrix={section} />;
	if (section.kind === "comparison") return <ComparisonEvidence spec={spec} section={section} />;
	let content;
	if (section.kind === "estimate") content = estimateDraft(section, {}).formula ?? `Unknown quantity at ${dollars(section.rate)} per ${section.unit}`;
	else if (section.kind === "analysis") content = <OriginalAnalysis spec={section} />;
	else content = <OriginalEvidence spec={section} />;
	return (
		<section aria-label={section.title} className={styles.item}>
			<strong>{section.title}</strong>
			{content}
		</section>
	);
}

export function OriginalEvidence({ spec }: { spec: Spec }) {
	if (spec.kind === "plan") return <PlanEditor spec={spec} />;
	if (spec.kind === "analysis") return <OriginalAnalysis spec={spec} />;
	if (spec.kind === "research") return (
		<div className={styles.review}>
			{spec.findings.map(finding => (
				<section key={finding.id} className={styles.item} aria-label={finding.claim}>
					<Evidence finding={finding} />
				</section>
			))}
		</div>
	);
	const decision = spec.kind === "answer" ? answerDraft(spec, {}).decision : spec;
	return (
		<div className={styles.review}>
			{spec.kind === "answer" && spec.sections.some(s => s.kind === "estimate") && <small>Estimates are illustrative.</small>}
			{spec.kind === "answer" && spec.sections.map(section => <OriginalSection key={section.id} spec={spec} section={section} />)}
			{spec.kind === "answer" && spec.charts?.map(chart => <Chart key={chart.id} chart={chart} />)}
			{!!spec.history?.length && (
				<details>
					<summary>Confirmed decisions ({spec.history.length})</summary>
					<ul>{spec.history.map((text, i) => <li key={i}>{text}</li>)}</ul>
				</details>
			)}
			{decision.questions.map(q => (
				<section key={q.id} className={styles.item}>
					<strong>{q.id} · {q.prompt}</strong>
					{q.context && <div>{q.context}</div>}
					<ul>{q.options.map(option => (
						<li key={option.label}>
							{option.label}{option.label === q.recommended && " · Recommended"}
							{option.detail && <div>{option.detail}</div>}
						</li>
					))}</ul>
					{q.reason && <div>{q.reason}</div>}
				</section>
			))}
		</div>
	);
}
