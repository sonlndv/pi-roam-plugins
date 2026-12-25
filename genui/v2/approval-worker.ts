import { agentTool, checkValue, schemaFingerprint, SessionRequestWrites, type Context, type RequestId, type Schema, str } from "@earendil-works/pi-roam/v1";
import { chord, raiseAsAgents, RequestSettled, withRequestInvocation } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { genui } from "../plugin.ts";
import { ActionApproval, ActionInput, actionArguments, approvalDecision, approvalLifetime, type Action } from "./approval.ts";

const requestKey = genui.id("action-request");
const deadlineKey = genui.id("action-deadline");
const targetKey = genui.id("action-target");
const actionKey = "approved-action";
const result = (text: string, isError = false) => ({
	output: [{ type: "text" as const, text }],
	structuredOutput: text,
	...(isError ? { isError: true as const } : {}),
});

async function withdraw(request: RequestId | undefined, context: Context) {
	if (request === undefined) return;
	try {
		await chord(async (ctx) => {
			if (ctx.principal?.kind !== "worker") return;
			const writes = await ctx.get(SessionRequestWrites, { session: ctx.principal.session });
			await writes.withdraw({ request }, ctx);
		}, context);
	} catch {
		// Withdrawal is cleanup. A terminal task cannot execute from a later response.
	}
}

export const approveAction = defineTool({
	name: agentTool("son.genui", "approve_action"),
	description: "When new permission is missing and no native gate applies, ask an Admin to approve and run one concrete namespaced tool call. Supply exact, non-secret arguments as argumentsJson and state the action, target scope and consequences. Do not use for shell, scripts, indirect actions or to duplicate any native gate. Never retry a dismissed or uncertain action automatically.",
	direct: true,
	parameters: ActionInput,
	structuredOutputSchema: str(),
	replay: "safe",
	executionMode: "sequential",
	prepareArguments(raw) {
		const error = checkValue(ActionInput, raw);
		if (error) throw new Error(error);
		const input = raw as Action;
		const argumentsJson = JSON.stringify(actionArguments(input), null, 2).replace(
			/[\p{Cf}\p{Zl}\p{Zp}\u007f-\u009f]/gu,
			(char) => char.replace(/./gs, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, "0")}`),
		);
		return { ...input, argumentsJson };
	},
	async execute(input, api, context) {
		const args = actionArguments(input);
		const deadline = await api.memo(deadlineKey, api.now() + approvalLifetime, context);
		let request = await api.memo<RequestId>(requestKey, context);
		async function stop(message: string) {
			await withdraw(request, context);
			return result(message, true);
		}
		if (api.now() >= deadline)
			return stop("Approval expired. Do not execute or retry; verify target state if execution was interrupted.");
		const agent = await api.agent(context);
		const tool = agent.callable.find(({ name }) => name === input.tool);
		if (!tool || checkValue(tool.parameters as Schema, args) !== undefined)
			return stop("The exact action tool or its arguments are no longer available. Do not run a substitute.");
		if (tool.prepareArguments && JSON.stringify(tool.prepareArguments(structuredClone(args))) !== JSON.stringify(args))
			return stop("The tool rewrites these arguments. Supply its exact prepared arguments before asking.");
		const target = JSON.stringify([agent.cwd, tool.name, schemaFingerprint(tool.parameters as Schema, tool.name)]);
		if ((await api.memo(targetKey, target, context)) !== target)
			return stop("The action's tool schema or working directory changed. The prior approval cannot be used.");
		if (request === undefined) {
			const receipt = await raiseAsAgents(ActionApproval, { input, why: "This action needs new permission." }, withRequestInvocation(api, context));
			if (receipt.status !== "open" && receipt.status !== "resolved")
				return result("The approval request is no longer open. No action was run.", true);
			request = await api.memo(requestKey, receipt.request, context);
		}
		const settlement = await api.readSignal(RequestSettled, request, context);
		if (settlement?.kind !== "value") return { kind: "sleep", until: deadline, signals: [RequestSettled.key(request)] };
		const decision = approvalDecision(settlement.value.status, settlement.value.result);
		if (decision !== "approve") {
			const response = decision === "defer" ? "Deferred. Do not ask again until the person reopens it."
				: decision === "discuss" ? "Discussion only. Continue the discussion without acting."
				: "Not approved. Do not execute or ask again automatically.";
			return result(response);
		}
		if (api.now() >= deadline) return result("Approval expired before execution. Do not execute this action.", true);
		// Durable binds this key and payload to the parked call. A reconnect or
		// worker replay can get the existing child, never start another one.
		// Normal target validation, authorization, hooks and replay policy still apply.
		const outcome = await api.executeTool(input.tool, args, context, { key: actionKey });
		return result(JSON.stringify({
			status: outcome.isError ? "failed or interrupted; verify state before any further action" : "finished",
			output: outcome.structuredOutput,
			diagnostics: outcome.diagnostics,
		}), outcome.isError);
	},
	async cancel(_input, api, context) {
		await withdraw(await api.memo<RequestId>(requestKey, context), context);
	},
});
