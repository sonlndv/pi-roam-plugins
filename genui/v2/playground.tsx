import { useMemo, useRef, useState } from "react";
import { EvidenceScope } from "./evidence-charts.tsx";
import { QuickChoice } from "./quick-choice.tsx";
import { inlineDecision, quickQuestion } from "./quick.ts";
import { Panel } from "./panel.tsx";
import { readRound } from "./round.ts";
import { parseSpec } from "./spec.ts";
import type { Fields } from "./types.ts";

// No Pi hooks or conversation reference. All changes disappear on Restart.
export function Playground({ source }: { source: string }) {
	const [round, save] = useState(() => readRound(null));
	const focusDraft = useRef(false);
	const [library, update] = useState<Fields>({});
	const parsed = useMemo(() => {
		try {
			return parseSpec(source);
		} catch (error) {
			return error instanceof Error ? error.message : "Invalid JSON";
		}
	}, [source]);
	const unavailable = "Preview only. Nothing is saved or sent. Restart resets the preview.";
	if (typeof parsed === "string") return <><div role="alert">{parsed}</div><small>{unavailable}</small></>;
	const quick = quickQuestion(parsed, round, true);
	if (quick) {
		return (
			<QuickChoice
				{...quick}
				busy={false}
				status={unavailable}
				send={() => {}}
				startDraft={(fields) => {
					focusDraft.current = true;
					save({ ...round, fields });
				}}
			/>
		);
	}
	return (
		<EvidenceScope spec={parsed}>
			{(spec) => (
				<Panel
					spec={spec}
					inline={!!inlineDecision(spec, true)}
					focusDraft={focusDraft}
					round={round}
					save={save}
					library={library}
					saveView={(name, value) =>
						update((prev) => {
							const next = { ...prev };
							if (value === null) delete next[name];
							else next[name] = value;
							return next;
						})
					}
					busy={false}
					queued={false}
					status=""
					unavailable={unavailable}
					submit={() => {}}
				/>
			)}
		</EvidenceScope>
	);
}
