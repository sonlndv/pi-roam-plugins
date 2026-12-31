import { Button } from "@earendil-works/elanor-react";
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useConversationLocation } from "@earendil-works/pi-roam/v1/web/sessions";
import { MediaAccessPart } from "./media-access.tsx";
import { MediaGallery } from "./media-gallery.tsx";
import { MediaView } from "./media-view.tsx";
import { readMedia, type PreviewSpec } from "./media.ts";
import { InlineDisplayControls, ShowAnswerOnce } from "./media-display-controls.tsx";
import type { DisplayIntent } from "./media-display.ts";
import { useInlineDisplay } from "./media-display-watch.ts";
import { sessionOf, type Target } from "./v2/target.ts";
import styles from "./media.module.css";

export type Slot = { snippet: HTMLElement; mount: HTMLElement; block: number; source: string; rootIndex?: number };
export type GalleryEntry = { slot: Slot; spec: Exclude<PreviewSpec, { requestRef: string }> };
type Candidate = { visible: Set<HTMLElement>; prompt: HTMLDivElement | null };
const elections = new WeakMap<HTMLElement, Election>();
const mountElection = new WeakMap<HTMLElement, Election>();
const canRestore = () => document.activeElement === document.body || document.activeElement?.matches("main[data-command-scope]");

// The parent's layout cleanup removes the portal hosts before the answer effect unwinds.
export function removeMediaMount(mount: HTMLElement) {
	const election = mountElection.get(mount);
	if (election) {
		election.losing(mount);
		for (const candidate of election.candidates) candidate.visible.delete(mount);
	}
	mount.remove();
	if (election) queueMicrotask(() => { election.update(); election.restoreSoon(); });
}

// One prompt per transcript, not one per historical answer or media fence.
class Election {
	readonly candidates = new Set<Candidate>();
	readonly listeners = new Set<() => void>();
	selected?: HTMLElement;
	focused?: HTMLElement;
	fallback?: { node: HTMLElement; until: number };
	restore = false;
	readonly transcript: HTMLElement;
	constructor(transcript: HTMLElement) { this.transcript = transcript; }
	focusIn = (event: FocusEvent) => {
		const mount = event.target instanceof HTMLElement ? event.target.closest("[data-genui-display-prompt]")?.parentElement : undefined;
		this.focused = mount && mountElection.get(mount) === this ? mount : undefined;
		if (event.target !== this.fallback?.node) this.fallback = undefined;
	};
	losing(mount: HTMLElement) {
		if (mount.querySelector("[data-genui-display-prompt]")?.contains(document.activeElement) || (this.focused === mount && canRestore())) {
			this.focused = undefined;
			this.restore = true;
		}
	}
	claimFocus(prompt: HTMLElement) {
		const allowed = (this.restore && canRestore()) || (this.fallback &&
			document.activeElement === this.fallback.node && performance.now() <= this.fallback.until);
		if (!allowed) return;
		this.restore = false;
		this.fallback = undefined;
		prompt.focus({ preventScroll: true });
	}
	restoreSoon() {
		if (!this.restore) return;
		requestAnimationFrame(() => {
			if (!this.restore || !this.transcript.isConnected) return;
			if (!canRestore()) { this.restore = false; return; }
			const next = this.selected?.querySelector<HTMLElement>("[data-genui-display-prompt]");
			if (next) { this.claimFocus(next); return; }
			this.restore = false;
			const scroller = this.transcript.querySelector<HTMLElement>("[data-transcript-scroller]")
				?? this.transcript.closest<HTMLElement>("[data-transcript-scroller]");
			if (scroller) {
				// Intersection entries for the new rows can arrive one layout after the trim.
				this.fallback = { node: scroller, until: performance.now() + 300 };
				scroller.focus({ preventScroll: true });
			}
		});
	}
	subscribe = (notify: () => void) => {
		this.listeners.add(notify);
		return () => { this.listeners.delete(notify); };
	};
	update() {
		if ([...this.candidates].some(c => c.prompt?.parentElement === this.selected && c.prompt?.contains(document.activeElement))) return;
		const before = this.selected;
		let first: HTMLElement | undefined;
		for (const candidate of this.candidates) for (const visible of candidate.visible) {
			if (visible.isConnected && (!first || visible.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) first = visible;
		}
		this.selected = first;
		if (first !== before) for (const notify of this.listeners) notify();
	}
}

function usePrompt(slots: readonly Slot[], enabled: boolean) {
	const transcript = slots[0]?.snippet.closest<HTMLElement>("[data-transcript]");
	const election = useMemo(() => {
		if (!transcript) return;
		const existing = elections.get(transcript);
		if (existing) return existing;
		const created = new Election(transcript);
		elections.set(transcript, created);
		return created;
	}, [transcript]);
	const candidate = useRef<Candidate>({ visible: new Set(), prompt: null }).current;
	const selected = useSyncExternalStore(election?.subscribe ?? noSubscription, () => election?.selected, () => undefined);
	useLayoutEffect(() => {
		if (!enabled || !election || !transcript) return;
		if (election.candidates.size === 0) document.addEventListener("focusin", election.focusIn);
		election.candidates.add(candidate);
		const scroller = transcript.closest("[data-transcript-scroller]") ?? transcript.querySelector("[data-transcript-scroller]");
		const observer = new IntersectionObserver(entries => {
			for (const { isIntersecting, target } of entries) {
				if (target instanceof HTMLElement) {
					if (isIntersecting) candidate.visible.add(target);
					else candidate.visible.delete(target);
				}
			}
			election.update();
		}, { root: scroller });
		for (const slot of slots) {
			mountElection.set(slot.mount, election);
			observer.observe(slot.mount);
		}
		const focusChanged = () => queueMicrotask(() => election.update());
		transcript.addEventListener("focusout", focusChanged);
		return () => {
			for (const slot of slots) {
				election.losing(slot.mount);
				mountElection.delete(slot.mount);
			}
			transcript.removeEventListener("focusout", focusChanged);
			observer.disconnect();
			candidate.visible.clear();
			election.candidates.delete(candidate);
			if (election.candidates.size === 0) document.removeEventListener("focusin", election.focusIn);
			election.update();
			election.restoreSoon();
		};
	}, [candidate, enabled, election, transcript, slots]);
	const own = enabled && slots.find(slot => slot.mount === selected);
	useLayoutEffect(() => {
		if (own && candidate.prompt) election?.claimFocus(candidate.prompt);
	}, [candidate, election, own]);
	return { own, candidate };
}
const noSubscription = () => () => {};

export function MediaAnswer({ slots }: { slots: readonly Slot[] }) {
	const target = slots[0] && sessionOf(slots[0].snippet);
	return target ? <MountedAnswer {...{ slots, target }} /> : null;
}

function MountedAnswer({ slots, target }: { slots: readonly Slot[]; target: Target }) {
	const display = useInlineDisplay();
	const side = useSessionSide();
	const status = useRef<HTMLDivElement>(null);
	const returnFocus = useRef(false);
	const location = useConversationLocation(target.session, target.conversation);
	const chosen = location.kind === "ready" ? location.chosen : undefined;
	const policy = "policy" in display ? display.policy : undefined;
	const [once, showOnce] = useState<string>();
	const scope = policy && chosen ? JSON.stringify([
		target, chosen, "person" in display && display.person, policy.revision, slots.map(slot => slot.source),
	]) : undefined;
	const asking = policy?.mode === "ask" && scope !== undefined;
	const oneView = asking && scope === once;
	const mode = chosen && (policy?.mode === "allowed" ? "allowed" : oneView ? "once-in-view" : undefined);
	const revision = policy?.revision;
	const intent = useMemo<DisplayIntent | undefined>(() => mode && revision !== undefined ? { mode, revision } : undefined, [mode, revision]);
	useLayoutEffect(() => {
		if (!scope || scope !== once || !asking) showOnce(undefined);
	}, [scope, once, asking]);
	const { hosts, firstValid, known } = useMemo(() => {
		const hosts: { slot: Slot; spec: PreviewSpec | undefined; group?: GalleryEntry[] }[] = [];
		const known: Slot[] = [];
		let firstValid: Slot | undefined;
		let run: GalleryEntry[] = [];
		const flush = () => {
			const first = run[0];
			if (!first) return;
			const hasImage = run.some(({ spec }) => spec.kind === "image");
			if (hasImage && run.length > 1) {
				hosts.push({ ...first, group: run });
				known.push(first.slot);
			} else {
				hosts.push(...run);
				known.push(...run.map(({ slot }) => slot));
			}
			run = [];
		};
		for (const slot of slots) {
			let spec: PreviewSpec | undefined;
			try { spec = readMedia(slot.source); } catch { spec = undefined; }
			if (spec) firstValid ??= slot;
			const original = spec && !("requestRef" in spec) ? spec : undefined;
			if (original && slot.rootIndex !== undefined) {
				const previous = run[run.length - 1]?.slot.rootIndex;
				if (previous !== undefined && slot.rootIndex !== previous + 1) flush();
				run.push({ slot, spec: original });
			} else {
				flush();
				hosts.push({ slot, spec });
				if (original) known.push(slot);
			}
		}
		flush();
		return { hosts, firstValid, known };
	}, [slots]);
	const { own, candidate } = usePrompt(known, asking && !oneView && known.length > 0);
	const privateAsk = asking && !oneView && known.length === 0;
	useLayoutEffect(() => {
		if (own || !returnFocus.current || !status.current) return;
		returnFocus.current = false;
		if (canRestore()) status.current.focus({ preventScroll: true });
	}, [own, intent, policy?.mode]);
	const beforeChoice = () => {
		returnFocus.current = !!candidate.prompt?.contains(document.activeElement) || !!status.current?.contains(document.activeElement);
	};
	const onceHere = () => { beforeChoice(); showOnce(scope); };
	return <>{hosts.map(({ slot, spec, group }) => createPortal(<>
		{own === slot && <div ref={node => { candidate.prompt = node; }} tabIndex={-1} data-genui-display-prompt="">
			<InlineDisplayControls display={display} surface="inline" beforeChange={beforeChoice} once={() => showOnce(scope)} />
		</div>}
		{group ? <MediaGallery key={scope} slots={group} intent={intent} />
			: <MediaView spec={spec} snippet={slot.snippet} intent={intent} />}
		{slot === firstValid && <div ref={status} tabIndex={-1} className={styles.displayStatus} data-genui-display-status="">
			{policy?.mode === "blocked" || "message" in display || privateAsk ? <>
				<span role="status">{policy?.mode === "blocked" ? "Inline pictures and videos are off for you."
					: "message" in display ? display.message : "This preview isn’t available here."}</span>
				{privateAsk && <details className={styles.privateChoice} data-genui-private-display="">
					<summary>Private preview options…</summary>
					<ShowAnswerOnce onChoose={onceHere} />
				</details>}
				{side && <Button density="compact" hierarchy="tertiary"
					onClick={() => side.open(MediaAccessPart, undefined, { pending: true, focus: true })}>Media access</Button>}
			</> : <span className={styles.srOnly} role="status">{oneView ? "Inline media is enabled for this answer only."
				: intent ? "Inline media is enabled." : "Inline media is waiting for your choice."}</span>}
		</div>}
	</>, slot.mount, String(slot.block)))}</>;
}
