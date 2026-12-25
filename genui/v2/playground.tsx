import { useMemo, useState } from "react";
import { EvidenceScope } from "./evidence-charts.tsx";
import { questionDraft } from "./decision.ts";
import { QuickChoice } from "./quick-choice.tsx";
import { quickQuestion } from "./quick.ts";
import { Panel } from "./panel.tsx";
import { readRound } from "./round.ts";
import { parseSpec } from "./spec.ts";
import type { Fields } from "./types.ts";

// No Pi hooks or conversation reference. All changes disappear on Restart.
export function Playground({ source }: { source: string }) {
	const [round, save] = useState(() => readRound(null));
	const [library, update] = useState<Fields>({});
	const parsed = useMemo(() => {
		try {
			return parseSpec(source);
		} catch (error) {
			return error instanceof Error ? error.message : "Invalid JSON";
		}
	}, [source]);
	if (typeof parsed === "string") return <div role="alert">{parsed}</div>;
	const unavailable = "Preview only. Nothing is saved or sent.";
	const quick = quickQuestion(parsed, round, true);
	if (quick) {
		const { noteKey } = questionDraft(quick.question, round.fields);
		return (
			<QuickChoice
				{...quick}
				busy={false}
				status={unavailable}
				send={() => {}}
				addNote={() => save({ ...round, fields: { [noteKey]: "" } })}
			/>
		);
	}
	return (
		<EvidenceScope spec={parsed}>
			{(spec) => (
				<Panel
					spec={spec}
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
