import { checkValue, type SessionId } from "@earendil-works/pi-roam/v1";
import { ConversationKey, inputAuthor, saidParts } from "@earendil-works/pi-roam/v1/harness";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { deliver } from "./round.ts";

export type Target = { session: SessionId; conversation: ConversationKey };
export function sessionOf(from: HTMLElement): Target | undefined {
	const conversation = from.closest<HTMLElement>("[data-transcript]")?.dataset.transcript;
	const coding = from.closest<HTMLElement>("[data-coding-session]")?.dataset.codingSession;
	const transcript = from.closest<HTMLElement>("[data-transcript-session]")?.dataset.transcriptSession;
	if (coding !== undefined && transcript !== undefined && coding !== transcript) return;
	const session = coding ?? transcript;
	if (!session || !conversation || checkValue(ConversationKey, conversation) !== undefined) return;
	return { session: session as SessionId, conversation: conversation as ConversationKey };
}
export function uniqueTarget(composers: Iterable<ComposerButtonProps>, target: Target) {
	const matches = Array.from(composers).filter(
		({ where }) => where.conversation === target.conversation && where.session === target.session,
	);
	return matches.length === 1 ? matches[0] : undefined;
}

type Route = {
	snippet: HTMLElement;
	snippets?: HTMLElement[];
	target: Target;
	composers: Set<ComposerButtonProps>;
	permitted: boolean;
};

// Bind the click to its original mount and grant. A remount, lost permission,
// switch or ambiguity during reservation must not follow the user to a new tab.
export async function deliverTo(route: Route, ...[spec, saved, commit, send, quick]: Parameters<typeof deliver>) {
	function check() {
		const { snippet, target, composers, permitted } = route;
		if (!permitted) throw new Error("Check permission to send in the original conversation.");
		const attached = (node: HTMLElement) => {
			const here = sessionOf(node);
			return node.isConnected && here?.session === target.session && here.conversation === target.conversation;
		};
		if (!attached(snippet) || (route.snippets && !route.snippets.every(attached)) || !uniqueTarget(composers, target))
			throw new Error("Open exactly one matching conversation to send.");
	}
	check();
	await deliver(
		spec,
		saved,
		commit,
		(args) => {
			check();
			return send(args);
		},
		quick,
	);
}

// The inbox exposes no request ID. Match the personal follow-up for display only;
// never treat a text match as a delivery acknowledgement or retry authority.
type Queued = { mode: string; content?: { type: string; text?: string }[]; entry?: { kind: string; data?: unknown } };
export function inQueue(view: unknown, person: string | undefined, text: string) {
	const items = (view as { docs?: { "pi.inbox"?: { items?: Queued[] } } } | null)?.docs?.["pi.inbox"]?.items;
	return (
		!!person &&
		!!items?.some(({ entry, mode, content }) => {
			if (!entry || mode !== "followUp" || !Array.isArray(content)) return false;
			const author = inputAuthor(entry);
			return (
				author?.kind === "person" &&
				author.person === person &&
				saidParts(content, entry).some((part) => part.type === "text" && part.text === text)
			);
		})
	);
}
