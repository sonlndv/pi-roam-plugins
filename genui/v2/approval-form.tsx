import { Button, Stack, Text } from "@earendil-works/elanor-react";
import type { RequestFormProps } from "@earendil-works/pi-roam/v1/web";
import { useRef } from "react";
import type { Action, ApprovalAnswer } from "./approval.ts";
import approval from "./approval.module.css";
import styles from "./decision.module.css";

export function ApprovalForm(form: RequestFormProps<Action, ApprovalAnswer>) {
	const active = useRef(false);
	if (!form.canAnswer || form.refreshing || form.status !== "open") return null;
	const { input } = form;
	async function respond(decision: ApprovalAnswer["decision"] | "reject") {
		if (active.current || form.pending || !form.canAnswer) return;
		active.current = true;
		try {
			await (decision === "reject" ? form.decline() : form.answer({ decision }));
		} finally {
			active.current = false;
		}
	}
	return (
		<Stack align="stretch" gap="small">
			<div className={styles.approvalDetails} aria-label="Action details">
				<div><strong>Action:</strong> {input.action}</div>
				<div><strong>Scope:</strong> {input.scope}</div>
				<div><strong>Consequences:</strong> {input.consequences}</div>
				<div><strong>Tool:</strong> <code>{input.tool}</code></div>
				<pre aria-label="Exact tool arguments">{input.argumentsJson}</pre>
				<Text>Applies to this action only. Rejection, deferral and discussion do not run the action.</Text>
			</div>
			{form.failed && <span role="alert">Pi could not confirm the response. Check the request before trying again.</span>}
			<div className={`${styles.row} ${approval.actions}`}>
				<Button disabled={form.pending} onClick={() => void respond("approve")}>Approve &amp; proceed</Button>
				<Button hierarchy="secondary" disabled={form.pending} onClick={() => void respond("reject")}>Reject</Button>
				<Button hierarchy="tertiary" disabled={form.pending} onClick={() => void respond("defer")}>Decide later</Button>
				<Button hierarchy="tertiary" disabled={form.pending} onClick={() => void respond("discuss")}>Discuss only</Button>
			</div>
		</Stack>
	);
}
