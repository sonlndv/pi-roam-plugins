import { AssistantEntry, type PersonId, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { INPUT_ENTRY, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { type ConversationView, type EntryRecord, useAction, useHeld, useMe } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { redact } from "./redact.ts";

const MAX_CHARS = 64_000;
const MAX_ENTRIES = 100;
// A long run is mostly tool entries, which are skipped. Look past them, but not through the whole history.
const PAGE = 100;
const MAX_PAGES = 10;
const ENOUGH_PAGES = 3; // once the request being worked on is in

function visible(entry: EntryRecord, person: PersonId) {
	const message = entry.model?.[0];
	if (entry.kind === INPUT_ENTRY && message?.role === "user" && Array.isArray(message.content)) {
		const author = inputAuthor(entry);
		if (author?.kind !== "person" || author.person !== person) return;
		// Preserve paths in the person's words, never sender, chat digest, mention subject or expanded files.
		const parts = saidParts(message.content, entry);
		return { role: "User", text: parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n") };
	}
	if (
		entry.kind === AssistantEntry.kind &&
		message?.role === "assistant" &&
		message.stopReason === "stop" &&
		!message.content.some((p) => p.type === "toolCall")
	) {
		return {
			role: "Assistant",
			text: message.content.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n"),
		};
	}
}

/** Pi's entries page is oldest first even for descending queries. Spend the budget newest first. */
export function transcript(entries: readonly EntryRecord[], person: PersonId): string {
	const lines: string[] = [];
	let remaining = MAX_CHARS;
	for (const entry of entries.toReversed()) {
		if (lines.length === MAX_ENTRIES) break;
		const part = visible(entry, person);
		const text = part && redact(part.text).trim();
		if (!text) continue;
		const prefix = `${part.role}: `;
		const available = remaining - prefix.length - (lines.length ? 2 : 0);
		if (available < 2) break;
		const clipped = text.length > available ? `${text.slice(0, available - 1)}…`.toWellFormed() : text;
		lines.push(prefix + clipped);
		remaining = available - clipped.length;
		if (!remaining) break;
	}
	return lines.reverse().join("\n\n");
}

type Page = { items: readonly EntryRecord[]; more: boolean };
/** Read back from `last` until the budget is spent on visible messages, not on the tool entries between them. */
export async function gather(
	read: (maxEntry: EntryRecord["id"]) => Promise<Page>,
	last: EntryRecord["id"],
	person: PersonId,
): Promise<string> {
	const found: EntryRecord[] = [];
	let chars = 0;
	for (let page = 0, max = last; page < MAX_PAGES; page++) {
		const { items, more } = await read(max);
		const shown = items.filter((entry) => {
			const text = visible(entry, person)?.text;
			chars += text?.length ?? 0;
			return !!text;
		});
		found.unshift(...shown);
		const asked = page + 1 >= ENOUGH_PAGES && found.some((entry) => entry.kind === INPUT_ENTRY);
		const oldest = items[0]?.id;
		if (!more || asked || !oldest || oldest <= 1 || found.length >= MAX_ENTRIES || chars >= MAX_CHARS) break;
		max = (oldest - 1) as EntryRecord["id"];
	}
	return transcript(found, person);
}

/** Share the composer's hold; don't subscribe to streaming updates or touch the main run. */
export function useSnapshot({ workspace, session, conversation }: MentionWhere) {
	const params = session === undefined || conversation === undefined ? undefined : { session, conversation };
	const feed = useHeld(AgentConversation, params, []);
	const reader = feed.kind === "ready" && feed.held.can.send ? feed.held.can.read : undefined;
	const me = useMe();
	const person = me?.kind === "person" ? me.person : undefined;
	const { overlap } = useAction(reader);
	return useCallback(
		async function snapshot(where: MentionWhere, signal: AbortSignal): Promise<string> {
			signal.throwIfAborted();
			if (
				!reader ||
				!person ||
				where.session !== session ||
				where.conversation !== conversation ||
				where.workspace !== workspace
			)
				throw new Error("Main conversation unavailable");
			// Pin the committed tail before any await. Live/inbox documents are never read.
			const view = reader.view.value as ConversationView | null;
			const maxEntry = view?.entries.at(-1)?.id;
			if (maxEntry === undefined) return "";
			return gather(
				async (max) => {
					const result = await overlap((ctx) =>
						reader.entries({ maxEntry: max, order: "descending", limit: PAGE }, withAbortSignal(signal, ctx)),
					);
					signal.throwIfAborted();
					if (result.kind === "failed") throw new Error(result.error);
					return result.value as Page;
				},
				maxEntry,
				person,
			);
		},
		[reader, person, workspace, session, conversation, overlap],
	);
}
