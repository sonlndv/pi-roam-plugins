import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { watchTheme } from "../theme.ts";
import { chartStatus } from "./evidence.ts";
import type { EvidenceChart, RoundSpec, Spec } from "./types.ts";
import styles from "./matrix.module.css";

// The editor, preview and delivery must see the same failures. Keep this
// device's renderer state out of the synced draft and the authoring schema.
const Report = createContext<(chart: EvidenceChart) => void>(() => {});
export function EvidenceScope({ spec, children }: { spec: RoundSpec; children: (current: RoundSpec) => ReactNode }) {
	const [failed, setFailed] = useState(() => new Set<EvidenceChart>());
	const report = useCallback((chart: EvidenceChart) => {
		setFailed((old) => (old.has(chart) ? old : new Set(old).add(chart)));
	}, []);
	const current = useMemo(() => {
		if (!failed.size) return spec;
		function apply(card: Spec): Spec {
			if (card.kind !== "answer" || !card.charts) return card;
			return { ...card, charts: card.charts.map((c) => (failed.has(c) ? { ...c, failed: true } : c)) };
		}
		if (spec.kind !== "mixed") return apply(spec);
		return { ...spec, parts: spec.parts.map((part) => ({ ...part, spec: apply(part.spec) })) };
	}, [spec, failed]);
	return <Report.Provider value={report}>{children(current)}</Report.Provider>;
}

// Chart and alternative table share one bounded series, never two independent
// datasets that merely happen to have the same title.
export function Chart({ chart }: { chart: EvidenceChart }) {
	const { points, title, table } = chart;
	const { problem, supported } = chartStatus(chart);
	const report = useContext(Report);
	const canvas = useRef<HTMLCanvasElement>(null);
	useLayoutEffect(() => {
		const node = canvas.current;
		if (!node) return;
		const lost = () => report(chart);
		const draw = () => {
			try {
				const ctx = node.getContext("2d");
				if (!ctx) return lost();
				const width = node.width / points.length;
				const max = Math.max(...points.map((p) => p.value!)) || 1;
				ctx.fillStyle = getComputedStyle(node).color;
				ctx.clearRect(0, 0, node.width, node.height);
				for (const [i, point] of points.entries()) {
					const height = (point.value! / max) * node.height;
					ctx.fillRect((i + 0.15) * width, node.height - height, 0.7 * width, height);
				}
			} catch {
				lost();
			}
		};
		try {
			draw();
			const stop = watchTheme(draw);
			node.addEventListener("contextlost", lost);
			return () => {
				stop();
				node.removeEventListener("contextlost", lost);
			};
		} catch {
			lost();
		}
	}, [chart, points, report]);
	return (
		<section aria-label={title} className={styles.chart}>
			<strong>{title} · Illustrative</strong>
			{problem ? (
				<span role="alert">Chart unavailable. {problem} {supported && "The table shows the same values."}</span>
			) : (
				<details open>
					<summary>Chart · left to right</summary>
					<canvas ref={canvas} width={640} height={120} aria-hidden="true" style={{ width: "100%" }} />
					{!table && points.map((p) => `${p.label}: ${p.value}`).join(" · ")}
				</details>
			)}
			{table && (
				<div className={styles.scroll} role="region" aria-label={`Chart values: ${title}`} tabIndex={0}>
					<table aria-label={title}>
						<tbody>
							{points.map(({ label, value }, i) => (
								<tr key={i}>
									<th scope="row">{label}</th>
									<td>{value ?? "Unknown"}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}
		</section>
	);
}
