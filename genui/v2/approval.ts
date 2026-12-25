import { admin, checkValue, obj, oneOf, str, type JsonObject, type Static } from "@earendil-works/pi-roam/v1";
import { genui } from "../plugin.ts";

export const approvalLifetime = 10 * 60_000;
const summary = str({ max: 1000, pattern: "\\S" });
export const ActionInput = obj({
	// Use an exact, concrete tool, not an interpreter or another GenUI tool.
	tool: str({ max: 160, pattern: "^[A-Za-z0-9_]+__[A-Za-z0-9_]+$" }),
	argumentsJson: str({ max: 8000 }),
	action: summary,
	scope: summary,
	consequences: summary,
});
export const ApprovalResponse = obj({ decision: oneOf("approve", "defer", "discuss") });
export type Action = Static<typeof ActionInput>;
export type ApprovalAnswer = Static<typeof ApprovalResponse>;

export const ActionApproval = genui.request("action-approval", {
	version: 1,
	input: ActionInput,
	answer: ApprovalResponse,
	answeredBy: { atLeast: admin },
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	lasts: approvalLifetime,
	title: "Action approval",
	describe: ({ action }) => action,
	waiting: "Waiting for one-time approval",
});

export function actionArguments(action: Action): JsonObject {
	if (action.tool.startsWith("son__genui__")) throw new Error("Use one concrete action tool, not GenUI itself.");
	const parsed = JSON.parse(action.argumentsJson);
	if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Tool arguments must be a JSON object.");
	// Reject values that are lost, rewritten or visually hidden by JSON or object handling.
	function validate(value: unknown): void {
		if (typeof value === "number" && (!Number.isFinite(value) || (Number.isInteger(value) && !Number.isSafeInteger(value))))
			throw new Error("Use exact JSON numbers or strings for tool arguments.");
		if (value && typeof value === "object") {
			for (const [key, member] of Object.entries(value)) {
				if (["__proto__", "constructor", "prototype"].includes(key)) throw new Error("Unsafe tool argument key.");
				validate(member);
			}
		}
	}
	validate(parsed);
	return parsed;
}

export function approvalDecision(status: string, result: unknown): ApprovalAnswer["decision"] | undefined {
	if (status !== "resolved" || checkValue(ApprovalResponse, result) !== undefined) return;
	return (result as ApprovalAnswer).decision;
}
