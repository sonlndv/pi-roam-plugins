import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { inlineDecision, quickQuestion } from "./quick.ts";
import { QuickChoice } from "./quick-choice.tsx";
import { Component, useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { cardReply, offersKey, type Collect } from "./legacy.ts";
import { EvidenceScope } from "./evidence-charts.tsx";
import { Panel } from "./panel.tsx";
import { readFields, readRound } from "./round.ts";
import { usePrivateState } from "./storage-web.ts";
import { deliverTo, inQueue, sessionOf, type Target } from "./target.ts";
import type { RoundSpec, Spec } from "./types.ts";
import styles from "../genui.module.css";

type Location = {
	interactiveCount?: number;
	snippet: HTMLElement;
	answerKey: string;
	composers: Set<ComposerButtonProps>;
	receiver?: RefObject<Collect | null>;
};

// If a bad spec or private record fails to render, leave the original snippet
// visible. Never take down the surrounding transcript (or its other cards).
class Boundary extends Component<{ children: ReactNode }> {
	state = { failed: false };
	static getDerivedStateFromError() {
		return { failed: true };
	}
	render() {
		return this.state.failed ? <span role="alert">GenUI could not open this card.</span> : this.props.children;
	}
}
type Card = { spec: Spec; block: number; snippet: HTMLElement };
type Cards = Omit<Location, "snippet"> & { cards: Card[]; owner?: number | "legacy" };

function originalKey(target: Target, answerKey: string, { spec, block }: Card) {
	return spec.kind === "answer"
		? answerRecordKey(target, answerKey)
		: JSON.stringify(["v2", target.session, target.conversation, answerKey, block]);
}

export function NativeCards({ cards, answerKey, ...props }: Cards) {
	const last = cards.at(-1)!;
	const target = sessionOf(last.snippet);
	if (!target) return <span role="alert">Open the original conversation to use this card.</span>;
	if (cards.length === 1) {
		const key = originalKey(target, answerKey, last);
		return (
			<Boundary key={key}>
				<EvidenceScope spec={last.spec}>
					{(spec) => <Connected {...props} snippet={last.snippet} spec={spec} target={target} recordKey={key} />}
				</EvidenceScope>
			</Boundary>
		);
	}
	const key = JSON.stringify(["mixed", target.session, target.conversation, answerKey, cards.map((c) => c.block)]);
	return (
		<Boundary key={key}>
			<Mixed {...props} {...{ cards, answerKey, target }} recordKey={key} />
		</Boundary>
	);
}

// Check the original private keys in parallel, including unsynced page edits.
// A missing hold is not evidence of an empty record. Never copy a receipt,
// reservation or draft into the combined format.
function Earlier({ id, report }: { id: string; report: (id: string, saved?: boolean) => void }) {
	const { ready, value, status } = usePrivateState(id);
	const saved = ready ? value !== null : undefined;
	useLayoutEffect(() => report(id, saved), [id, saved, report]);
	return ready ? null : <span role="status">{status}</span>;
}

function Mixed({ cards, target, answerKey, recordKey, owner, receiver, ...props }: Cards & { target: Target; recordKey: string }) {
	const [earlier, setEarlier] = useState<Record<string, boolean | undefined>>({});
	const report = useCallback((id: string, saved?: boolean) => {
		setEarlier((old) => old[id] === saved ? old : { ...old, [id]: saved });
	}, []);
	const keys = cards.map((card) => originalKey(target, answerKey, card));
	const checked = keys.every((id) => earlier[id] !== undefined);
	const separate = keys.some((id) => earlier[id]);
	const current = usePrivateState(recordKey);
	const combined = current.ready && (!separate || current.value !== null);
	const snippets = useMemo(() => cards.map((c) => c.snippet), [cards]);
	const mixed = useMemo<RoundSpec>(() => ({
		kind: "mixed",
		title: "Combined reply",
		parts: cards.map(({ spec, block }) => ({ spec, block })),
	}), [cards]);
	return (
		<>
			{keys.map((id) => <Earlier key={id} id={id} report={report} />)}
			{!current.ready && <span role="status">{current.status}</span>}
			{checked && separate && current.ready && <>
				<p>Earlier cards have separate saved replies. They have not been combined.</p>
				{cards.map((card, i) => (
					<Boundary key={keys[i]}>
						<EvidenceScope spec={card.spec}>
							{(spec) => <Connected {...props} snippet={card.snippet} spec={spec} target={target}
								recordKey={keys[i]} receiver={!combined && owner === card.block ? receiver : undefined} />}
						</EvidenceScope>
					</Boundary>
				))}
			</>}
			{checked && combined && (
				<EvidenceScope spec={mixed}>
					{(spec) => (
						<Connected
							{...props}
							snippet={snippets.at(-1)!}
							{...{ snippets, spec, target, recordKey }}
							receiver={separate ? undefined : receiver}
						/>
					)}
				</EvidenceScope>
			)}
		</>
	);
}

export function answerRecordKey(target: Target, answerKey: string) {
	return JSON.stringify(["answer", target.session, target.conversation, answerKey]);
}

export function LegacyReply({ answerKey, ...props }: Location) {
	const target = sessionOf(props.snippet);
	if (!target) return null;
	const recordKey = answerRecordKey(target, answerKey);
	return (
		<Boundary key={recordKey}>
			<Connected {...props} spec={cardReply} target={target} recordKey={recordKey} />
		</Boundary>
	);
}

const VIEW = ["view"] as const;
const NONE = [] as const;
export function Connected({
	spec,
	interactiveCount,
	snippet,
	snippets,
	composers,
	target,
	recordKey,
	receiver,
}: Pick<Location, "snippet" | "composers" | "receiver" | "interactiveCount"> & { spec: RoundSpec; target: Target; recordKey: string; snippets?: HTMLElement[] }) {
	const draft = usePrivateState(recordKey);
	const views = usePrivateState("v2:views");
	const local = useMemo(() => readRound(draft.value), [draft.value]);
	const newer = useMemo(() => draft.newer ? readRound(draft.newer) : undefined, [draft.newer]);
	const lockedRecord = newer?.pending || newer?.sent ? newer : undefined;
	const round = lockedRecord ?? local;
	const library = useMemo(() => (views.value === null ? {} : readFields(JSON.parse(views.value))), [views.value]);
	const feed = useHeld(AgentConversation, target, round.sent ? VIEW : NONE);
	const sender = feed.kind === "ready" ? feed.held.can.send : undefined;
	const { run, pending } = useAction(sender);
	const [fault, report] = useState("");
	const sending = useRef(false);
	const focusOnResult = useRef(false);
	const focusDraft = useRef(false);
	const focusReply = useCallback(() => {
		const requested = focusOnResult.current;
		focusOnResult.current = false;
		return requested;
	}, []);
	const analysis = spec.kind === "analysis" || (spec.kind === "mixed" && spec.parts.some((p) => p.spec.kind === "analysis"));
	const ready = draft.ready && (!analysis || views.ready);
	useLayoutEffect(() => {
		if (!ready || spec === cardReply) return;
		const replaced = snippets ?? [snippet];
		for (const node of replaced) node.classList.add(styles.replaced);
		return () => {
			for (const node of replaced) node.classList.remove(styles.replaced);
		};
	}, [snippet, snippets, ready, spec]);
	// React can retire this visit while Pi is committing the reservation. Do
	// not let an earlier callback retain the right to use its old sender.
	const route = useMemo(
		() => ({ snippet, snippets, composers, target, permitted: false }),
		[snippet, snippets, composers, target.session, target.conversation, recordKey, draft.person, sender, ready],
	);
	useLayoutEffect(() => {
		route.permitted = !!(ready && draft.person && sender);
		return () => {
			route.permitted = false;
		};
	}, [route, ready, draft.person, sender]);
	useLayoutEffect(() => {
		if (!receiver || !ready) return;
		receiver.current = (from, text) => {
			const here = sessionOf(from);
			if (
				!from.isConnected ||
				!snippet.isConnected ||
				here?.session !== target.session ||
				here.conversation !== target.conversation
			)
				return "Open the original conversation to add this offer.";
			if (round.sent) return "Revise your reply first.";
			if (round.pending || sending.current || pending || draft.unsynced || draft.status)
				return "Wait for your draft to sync before adding this offer.";
			const included = [round.fields[offersKey], text].filter(Boolean).join("\n\n");
			if (included.length > 32000) return "Reduce the reply to 32,000 characters.";
			draft.save(JSON.stringify({ ...round, fields: { ...round.fields, [offersKey]: included } }));
		};
		return () => {
			receiver.current = null;
		};
	});
	if (spec === cardReply && draft.value === null) return null;
	if (!ready) return <span role="status">{draft.status || views.status}</span>;

	const standalone = interactiveCount === 1;
	async function submit(choice?: string, trigger?: HTMLElement) {
		if (sending.current || !sender || draft.status || lockedRecord) return;
		sending.current = true;
		focusOnResult.current = trigger === document.activeElement;
		// Reservation can reach the panel after delivery fails. Keep its focus
		// request alive for Retry, not for a rejected preflight or future sync.
		let reserved = !!round.pending;
		report("");
		try {
			const result = await run((ctx) =>
				deliverTo(
					route,
					spec,
					draft.value,
					draft.committer(),
					async (args) => {
						reserved = true;
						await sender.submit(args, ctx);
					},
					choice === undefined ? undefined : { choice, standalone },
				),
			);
			if (result.kind === "failed") {
				if (!reserved) focusOnResult.current = false;
				report(result.error);
			}
		} catch (error) {
			if (!reserved) focusOnResult.current = false;
			report(error instanceof Error ? error.message : "Could not confirm delivery.");
		} finally {
			sending.current = false;
		}
	}
	const quick = quickQuestion(spec, round, standalone);
	if (quick)
		return (
			<>
				<QuickChoice
					{...quick}
					send={submit}
					busy={pending}
					status={draft.status || (sender ? "" : "Waiting for permission to send to Pi.")}
					startDraft={(fields) => {
						if (sending.current || pending || draft.status) return;
						focusDraft.current = true;
						draft.save(JSON.stringify({ ...round, fields }));
					}}
				/>
				{fault && <span role="alert">{fault}</span>}
			</>
		);
	const queued =
		!!round.sent &&
		feed.kind === "ready" &&
		"view" in feed.held.data &&
		inQueue(feed.held.data.view, draft.person, round.sent.text);
	return (
		<>
			<Panel
				spec={spec}
				inline={!!inlineDecision(spec, standalone)}
				focusReply={focusReply}
				focusDraft={focusDraft}
				notices={<>
					{analysis && views.status && <span role="status">Views: {views.status}</span>}
					{fault && <span role="alert">{fault}</span>}
				</>}
				round={round}
				library={library}
				queued={queued}
				busy={pending}
				submit={(trigger) => submit(undefined, trigger)}
				status={lockedRecord ? "Not synced: another device has a newer reply. Copy your edits before reloading." : draft.status}
				recovery={lockedRecord ? local : undefined}
				unavailable={sender ? undefined : "Waiting for permission to send to Pi."}
				unsynced={draft.unsynced}
				flush={draft.flush}
				save={(next, mode) => {
					report("");
					draft.save(JSON.stringify(next), mode);
				}}
				saveView={(name, value) => {
					const next = { ...library };
					if (value === null) delete next[name];
					else next[name] = value;
					views.save(JSON.stringify(next));
				}}
			/>
		</>
	);
}
