import { uuidv7, withAbortSignal } from "@earendil-works/pi-roam/v1";
import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { useAction, useHost } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { Library, SideChat, type Turn } from "../contract.ts";

const errors = {
	stale: "This chat changed. Reopen it before sending again.",
	invalid: "This question is too long. Shorten the context or start a new side chat.",
	unavailable: "The conversation model is unavailable. Check the model selection and session permissions.",
	failed: "The model could not answer. Check the provider or try a shorter question.",
	timeout: "The model took too long to respond.",
	length: "The reply reached its length limit.",
	busy: "Too many side questions are running. Try again shortly.",
};

export function useAsk() {
	const host = useHost();
	const { overlap } = useAction();
	return useCallback(
		async function ask(
			where: MentionWhere,
			payload: { id: string; expected: number; turn: Turn; parent: string },
			signal: AbortSignal,
			onText: (full: string) => void,
		): Promise<void> {
			const { session, conversation } = where;
			if (!session || !conversation) throw new Error(errors.unavailable);
			signal.throwIfAborted();
			const result = await overlap(async (context) => {
				const ctx = withAbortSignal(signal, context);
				const ref = await host.get(SideChat, { session, conversation, request: uuidv7() }, ctx);
				try {
					if (!ref.ask || !ref.progress) return { status: "unavailable", text: "" } as const;
					const watch = await ref.progress.watch(ctx);
					try {
						watch.start(async (update) => {
							if (!signal.aborted && update.kind === "value" && update.value) onText(update.value);
						});
						return await ref.ask(payload, ctx);
					} finally {
						await watch.stop();
					}
				} finally {
					ref.release();
				}
			});
			signal.throwIfAborted();
			if (result.kind === "failed")
				throw new Error("Could not reach Side Chat. Check the connection and Send permission.");
			const { status, text } = result.value;
			if (text) onText(text);
			if (status !== "done") throw new Error(errors[status]);
		},
		[host, overlap],
	);
}

export function useLibrary({ session, conversation }: MentionWhere) {
	const host = useHost();
	const { overlap } = useAction();
	return useCallback(
		async (
			op: { kind: "list" } | { kind: "read"; id: string } | { kind: "remove"; id: string; expected: number },
		) => {
			if (!session || !conversation) throw Error(errors.unavailable);
			const result = await overlap(async (ctx) => {
				const ref = await host.get(Library, { session, conversation }, ctx);
				try {
					if (op.kind === "list" && ref.list) return { kind: "list", items: await ref.list({}, ctx) } as const;
					if (op.kind === "read" && ref.read)
						return { kind: "read", turns: await ref.read({ id: op.id }, ctx) } as const;
					if (op.kind === "remove" && ref.remove)
						return {
							kind: "remove",
							status: await ref.remove({ id: op.id, expected: op.expected }, ctx),
						} as const;
					throw Error(errors.unavailable);
				} finally {
					ref.release();
				}
			});
			if (result.kind === "failed") throw Error("Could not open side chats. Check your connection and permissions.");
			return result.value;
		},
		[host, overlap, session, conversation],
	);
}
