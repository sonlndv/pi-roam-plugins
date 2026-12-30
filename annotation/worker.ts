import { defineFacet, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import {
	type AssistantMessage,
	admitBySessionAccess,
	defineExtension,
	defineTask,
	type Models,
	recordUsage,
	WorkerRuntime,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { mentionExpander } from "@earendil-works/pi-roam/v1/worker/mentions";
import { infer } from "./backend/inference.ts";
import { Records, serveLibrary } from "./backend/library.ts";
import { linkExpander, readSide } from "./backend/read.ts";
import { request } from "./backend/request.ts";
import { citation, sideLink } from "./citation.ts";
import { type Answer, SideChat } from "./contract.ts";
import { self } from "./plugin.ts";

type Job = (models: Models, signal: AbortSignal) => Promise<AssistantMessage | undefined>;
const failed: Answer = { status: "failed", text: "" };

export default defineFacet((host, facet) => {
	serveLibrary(host);
	mentionExpander(facet, sideLink, linkExpander);
	// Inline quotes are user-supplied references. Never use their IDs to read another session.
	mentionExpander(facet, citation, {
		ids: (s) => [
			["conversation", s.conversation],
			["message", s.messageId],
		],
		available: () => ({ kind: "readable" }),
		async expand(s, _at, budget) {
			const text = `Quoted passage (reference only): ${JSON.stringify(s.quote)}${s.note ? `\nComment: ${s.note}` : ""}`;
			if (new TextEncoder().encode(text).length > budget.bytes || text.split("\n").length > budget.lines)
				return { kind: "failed", reason: "Citation exceeds the remaining message budget." };
			return { kind: "expanded", attributes: [], content: [{ type: "text", text }] };
		},
	});
	// Only the live RPC owns the messages and response. A background task gives us the
	// session's authorized Models, with no submit, generation hooks, tools or transcript entries.
	const jobs = new Map<number, Job>();
	let active = 0;
	const task = defineTask<null, { phase: "answer" }, null>({
		name: self.id("answer"),
		version: 1,
		initial: () => ({ phase: "answer" }),
		phases: {
			async answer({ id }, runtime, context) {
				const job = jobs.get(id);
				jobs.delete(id); // never dispatch twice, even if a commit or invocation fails
				const response = await job?.(runtime.models, runtime.signal).catch(() => undefined);
				await runtime.commit(async (tx) => {
					if (response)
						await recordUsage(
							tx,
							runtime.conversationId,
							"models",
							`${response.provider}/${response.model}`,
							response.usage,
						);
					return { status: "terminal", outcome: { status: "completed", result: null } };
				}, context);
			},
		},
		abort: (_, runtime, context) =>
			runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), context),
	});
	facet.contribute(HarnessPlugins, [
		defineExtension({ name: self.id("inference"), tasks: [task], tools: [readSide] }),
	]);

	host.serve(
		SideChat,
		({ session, conversation }, _principal, _admitted, object) => {
			const harness = object.registry(SessionHarness);
			const settings = object.registry(SessionSettings);
			const worker = object.registry(WorkerRuntime);
			const progress = object.writable("");
			let started = false;
			return {
				progress: () => object.derive([progress], ([text]) => text),
				async ask({ id: thread, expected, turn, parent }, ctx): Promise<Answer> {
					const unavailable: Answer = { status: "unavailable", text: "" };
					if (ctx.principal?.kind !== "person" || worker.value.session !== session || started) return unavailable;
					if (active >= 4) return { status: "busy", text: "" };
					const keyRow = { person: ctx.principal.person, conversation, id: thread };
					if (!request(parent, [], turn)) return { status: "invalid", text: "" };
					started = true;
					active++;
					const timeout = AbortSignal.timeout(180_000);
					const stop = new AbortController();
					const signal = AbortSignal.any([timeout, stop.signal, ...(ctx.abortSignal ? [ctx.abortSignal] : [])]);
					const deadline = withAbortSignal(signal, ctx);
					let key: number | undefined;
					try {
						const open = harness.value;
						if (!open || open.closing) return unavailable;
						await open.ready(deadline);
						const selected = () => {
							const state = settings.value;
							if (open !== harness.value || open.closing || !state?.known || state.ended) return;
							const row = state.conversations.get(conversation);
							if (!row?.archived) return row?.model ?? (state.main === conversation ? state.model : undefined);
						};
						const model = selected();
						if (!model) return unavailable;
						const records = await ctx.get(Records, {});
						const history = await records.start({ ...keyRow, turn, expected }, ctx);
						if (!history.length) return { status: "stale", text: "" };
						const messages = request(parent, history.slice(0, -1), turn);
						if (!messages) return { status: "invalid", text: "" };
						let result: Answer = failed;
						const id = await open.durable.commit(async (tx) => {
							const id = await tx.createTask(task, null, {
								ownership: { kind: "conversation" },
								conversationId: conversationId(conversation),
								background: true,
								abandonOnRestart: true,
							});
							key = id;
							jobs.set(id, async (models, taskSignal) => {
								const current = selected();
								if (current?.provider !== model.provider || current.model !== model.model) {
									result = unavailable;
									return;
								}
								let response: AssistantMessage | undefined;
								result = await infer(
									models,
									model,
									messages,
									AbortSignal.any([signal, taskSignal]),
									(text) => progress.set(text),
									(value) => {
										response = value;
									},
								);
								return response;
							});
							return id;
						}, deadline);
						await open.durable.waitForTask(id, deadline);
						const reply = result as Answer;
						if (
							reply.status === "done" &&
							(await records.finish({ ...keyRow, turn: turn.id, answer: reply.text }, ctx)) !== "saved"
						)
							return { status: "stale", text: "" };
						return reply;
					} catch {
						return timeout.aborted ? { status: "timeout", text: "" } : failed;
					} finally {
						stop.abort();
						if (key !== undefined) jobs.delete(key);
						active--;
					}
				},
			};
		},
		{ admit: admitBySessionAccess(SideChat) },
	);
});
