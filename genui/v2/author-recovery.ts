import type { Context } from "@earendil-works/pi-roam/v1";
import { inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import {
	type ConversationId,
	GenerationTask,
	type GenerationHooks,
	hook,
	type HookApi,
	InboxDoc,
	LiveDoc,
	ToolTask,
	UserEntry,
} from "@earendil-works/pi-roam/v1/worker";
import { parseSpec } from "./spec.ts";

// A fixed internal instruction, never interpolated model output, validator errors or a person's words.
// Durable displays a continuation as an agent message. Expand this marker
// for the corrective request only; the transcript stays readable.
const correction = "GenUI · Formatting choices (no tools or actions).";
const instruction = `GenUI formatting correction only (not a person's input). No tools, external actions, submissions or inferred answers. Use only the immediately preceding answer. Do not repeat work, diagrams, tables or existing controls. If plain text was requested or the last answer needs no correction, leave it as prose. Otherwise output only one missing or repaired fenced genui JSON block, preserving the previous intent and data. For choices use {"kind":"decision","title":"…","questions":[{"id":"Q1","prompt":"…","options":[{"label":"…"},{"label":"…"}]}]}. Mark approvals sensitive:true. Use only explicit alternatives or Yes/No for a confirmation. Never infer options, preselect, recommend or enable quick send. If unsure, keep the question readable in prose. Do not retry.`;

const plainText =
	/\b(?:plain[ -]?(?:text|markdown)|(?:text|markdown|prose)[ -]only|(?:just|only) (?:text|markdown|prose)|(?:no|without|skip|avoid|do not use|don't use) (?:any |the |a )?(?:interactive |decision )?(?:gen[ -]?ui|cards?|ui))\b|văn bản thuần|chỉ (?:dùng )?(?:văn bản|chữ)|không (?:dùng )?(?:genui|thẻ)/iu;

// Require a whole instruction here: “no buttons on the form” or “only use text messages”
// can describe the subject of a question rather than the format of the reply.
const textOnlyInstruction =
	/(?:^|[.,;:!?])[ \t]*(?:please |vui lòng )?(?:only use text|(?:no|do not use|don['’]t use) buttons|chỉ trả lời bằng (?:văn bản|chữ)|không dùng giao diện tương tác)(?: please)?[ \t]*(?:[.,;:!]|$)/imu;

// The web Markdown parser isn't available in a worker. Recognise only
// unambiguous top-level visual fences; other code, nested or open blocks
// and existing reply owners are reasons to leave the original alone.
function needsCorrection(text: string): boolean {
	if (text.length > 64_000) return false;
	const lines = text.trimEnd().split(/\r?\n/);
	let visual = false;
	let previous = "";
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		if (/^\s*(?:>|[-+*]\s|\d+[.)]\s)/.test(line)) return false;
		if (!/^\s*(?:`{3,}|~{3,})/.test(line)) {
			if (line.trim() && i < lines.length - 1) previous = line.trimEnd();
			continue;
		}
		const open = /^ {0,3}(```|~~~)\s*(mermaid|ui|genui)\s*$/i.exec(line);
		if (!open || /example.*:$/i.test(previous)) return false;
		const language = open[2].toLowerCase();
		const start = ++i;
		while (i < lines.length && !/^\s*(?:`{3,}|~{3,})/.test(lines[i])) i++;
		if (i < lines.length && lines[i].trim() !== open[1]) return false;
		const source = lines.slice(start, i).join("\n");
		if (language === "genui") {
			// Only a standalone malformed native block is a repair target.
			if (visual || i < lines.length - 1) return false;
			if (i === lines.length) return true;
			try {
				parseSpec(source);
				return false;
			} catch {
				return true;
			}
		}
		if (i === lines.length || (language === "ui" && /\b(?:Send|Queue)\b/i.test(source))) return false;
		visual = true;
		previous = "";
	}
	const question = lines.at(-1)!.replaceAll("**", "");
	if (!question.endsWith("?") || previous.endsWith(":")) return false;
	const choice = /^([\w-]{1,32}) or ([\w-]{1,32})\?$/i.exec(question);
	if (choice) return choice[1].toLowerCase() !== choice[2].toLowerCase();
	if (/^(?:(?:should|shall) (?:I|we)|may I|can I|would you like|do you (?:want|agree|approve)|use|proceed|go ahead|keep|enable|disable|continue|bạn có muốn|có nên)\b/iu.test(question))
		return true;
	// Preserve standalone grilling prompts, without asking the model to infer
	// a set of alternatives from an earlier visual or another answer.
	return lines.length === 1 && (
		/^which [^?]{1,100}\b(?:do you|would you|should we|shall I)\b[^?]*\? [\w-]{1,32} or [\w-]{1,32}\?$/i.test(question) ||
		/^(?:bạn (?:muốn|chọn)|chọn )/iu.test(question)
	);
}

const historyLimit = 64;

const onYield: GenerationHooks["onYield"] = async (answer, api, context) => {
	if (context.abortSignal?.aborted || answer.stopReason !== "stop") return;
	const text = answer.content
		.filter((part) => part.type === "text")
		.map((part) => part.text)
		.join("\n");
	if (!needsCorrection(text)) return;
	const { conversationId } = api;
	const run = (await api.snapshot(LiveDoc, conversationId, context))?.run;
	if (!run || run.first === undefined || run.taskId !== api.taskId || run.inputs.length !== 1) return;
	// The successor generation has a new task ID but the same run.first. Count the
	// committed pi.user continuation across retries/restarts; never rely on an in-memory counter.
	const page = await api.entries({ minEntryId: run.first }, historyLimit, undefined, context);
	if (page.next || page.items.some((entry) => UserEntry.is(entry))) return;
	const inputs = page.items.filter((entry) => inputAuthor(entry) !== undefined);
	if (inputs.length !== 1 || inputAuthor(inputs[0])?.kind !== "person") return;
	const message = inputs[0].model?.[0];
	if (message?.role !== "user" || typeof message.content === "string") return;
	const said = saidParts(message.content, inputs[0])
		.filter((part) => part.type === "text")
		.map((part) => part.text)
		.join("\n");
	if (!said.trim() || plainText.test(said) || textOnlyInstruction.test(said)) return;
	// Durable also checks queued input and resets atomically when committing the continuation.
	const inbox = await api.snapshot(InboxDoc, conversationId, context);
	if (inbox?.items.length || context.abortSignal?.aborted) return;
	return { kind: "continue", continue: correction };
};

export function recoveryHooks() {
	// Keep the common path free of extra storage reads on every tool. On a cold
	// restart between generation and a call, recover the marker from committed history.
	const active = new Map<ConversationId, boolean>();
	async function correcting(api: HookApi, context: Context) {
		const id = api.conversationId;
		if (active.has(id)) return active.get(id);
		const first = (await api.snapshot(LiveDoc, id, context))?.run?.first;
		if (first === undefined) return false;
		// onYield can add only the original answer and correction after this bounded prefix.
		const { items } = await api.entries(
			{ minEntryId: first, order: "ascending" },
			historyLimit + 2,
			undefined,
			context,
		);
		const latest = items.findLast((entry) => UserEntry.is(entry) || inputAuthor(entry));
		const recovering = latest?.model?.[0]?.content === correction;
		active.set(id, recovering);
		return recovering;
	}
	return [
		hook(GenerationTask, {
			onYield,
			beforeRequest({ messages }, api) {
				const last = messages.findLast((message) => message.role === "user");
				const recovering = last?.content === correction;
				active.set(api.conversationId, recovering);
				if (!recovering) return;
				return {
					messages: messages.map((message) => {
						if (message === last) return { ...message, content: instruction };
						return message.role === "system" ? { ...message, toolsAdded: [] } : message;
					}),
				};
			},
			onRunEnd(_end, api) {
				active.delete(api.conversationId);
			},
		}),
		// Hiding tools from the provider is not a gate: Durable checks offers against
		// the original transcript. Block even a hallucinated call, then end that round.
		hook(ToolTask, {
			async beforeTool(call, api, context) {
				if (!call.parent && (await correcting(api, context)))
					return { block: "No tool calls during a GenUI correction." };
			},
			async afterTool(call, result, api, context) {
				if (!call.parent && (await correcting(api, context))) return { ...result, control: { terminate: true } };
			},
		}),
	];
}
