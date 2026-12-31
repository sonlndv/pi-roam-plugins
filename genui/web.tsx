import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CodeIcon, Components, componentOf, ImageIcon, plugin, requestForm, usePopup } from "@earendil-works/pi-roam/v1/web";
import {
	AnswerFoot,
	type AnswerFootProps,
	type ComposerButtonProps,
	composerPart,
	SessionParts,
	sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { preferenceSection } from "@earendil-works/pi-roam/v1/web/preferences";
import { InlineDisplaySettings } from "./media-display-controls.tsx";
import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { maxMediaPerAnswer } from "./media.ts";
import { Composer } from "@earendil-works/elanor-react";
import type { MentionChip } from "@earendil-works/pi-roam/v1/web/mentions";
import { ReviewDrafts, type Draft } from "./image-review.tsx";
import { MediaAnswer, removeMediaMount } from "./media-answer.tsx";
import { MediaAccess, MediaAccessPart } from "./media-access.tsx";
import { Card } from "./card.tsx";
import { legacyOwner, type Collect } from "./v2/legacy.ts";
import { ActionApproval } from "./v2/approval.ts";
import { ApprovalForm } from "./v2/approval-form.tsx";
import { parseSpec } from "./v2/spec.ts";
import { NativeCards, LegacyReply } from "./v2/native.tsx";
import { fences, matches } from "./fences.ts";
import { Gallery } from "./gallery.tsx";
import { genui } from "./plugin.ts";
import styles from "./genui.module.css";

const gallery = plugin("son.genui").sidePart<undefined>("gallery");
const messages = genui.messages({ en: { gallery: "GenUI gallery", mediaAccess: "Media access", inlineMedia: "Inline pictures and videos" } });

type Slot = {
	snippet: HTMLElement;
	mount: HTMLElement;
	source: string;
	block: number;
	rootIndex?: number;
	native: boolean;
	media?: boolean;
	interactiveCount: number;
};

function readNative(slot: Slot) {
	try {
		return { ...slot, spec: parseSpec(slot.source) };
	} catch (error) {
		return { ...slot, error: error instanceof Error ? error.message : "Invalid card." };
	}
}

// A disclosure delays only the sandbox, never native evidence or a reply.
// Keep it mounted after first use: closing a view must not reset its inputs.
function LegacyView({ slot, position, children }: { slot: Slot; position: number; children: ReactNode }) {
	const { snippet, interactiveCount } = slot;
	const deferred = interactiveCount > 6;
	const [opened, setOpened] = useState(false);
	useLayoutEffect(() => {
		if (!deferred || opened) return;
		snippet.classList.add(styles.replaced);
		return () => snippet.classList.remove(styles.replaced);
	}, [snippet, deferred, opened]);
	if (!deferred) return children;
	return (
		<details
			onToggle={(event) => {
				if (event.currentTarget.open) setOpened(true);
			}}
		>
			<summary>Interactive view {position}</summary>
			{opened && children}
		</details>
	);
}

// Roam 1.10 exposes the finished Markdown via AnswerFoot, not a code-block
// registry. Place portals beside verified snippets and leave all other DOM alone.
function Cards({
	markdown,
	answerKey,
	composers,
}: {
	markdown: string;
	answerKey: string;
	composers: Set<ComposerButtonProps>;
}) {
	const anchor = useRef<HTMLSpanElement>(null);
	const blocks = useMemo(() => fences(markdown), [markdown]);
	const owner = useMemo(() => legacyOwner(blocks), [blocks]);
	const receiver = useRef<Collect | null>(null);
	const collect: Collect = (from, text) =>
		receiver.current ? receiver.current(from, text) : "No matching reply draft. Copy the text instead.";
	const [slots, setSlots] = useState<Slot[]>([]);
	useLayoutEffect(() => {
		const answer = anchor.current?.closest('[data-transcript-answer="final"]');
		const snippets = answer?.querySelectorAll<HTMLElement>("[data-transcript-markdown] [data-code-snippet]");
		if (!snippets) return;
		// A missing or ambiguous snippet must not turn a mixed answer into a standalone choice.
		const interactiveCount = blocks.filter((block) => block.interactive).length;
		const mounted: Slot[] = [];
		let mediaCount = 0;
		const sources = Array.from(snippets, (snippet) => snippet.querySelector("pre code")?.textContent ?? null);
		for (const { index, block } of matches(blocks, sources)) {
			const snippet = snippets[index];
			const { source, native, media, rootIndex } = blocks[block];
			if (media && ++mediaCount > maxMediaPerAnswer) continue;
			const mount = document.createElement("div");
			snippet.after(mount);
			mounted.push({ snippet, mount, source, native, media, block, interactiveCount, ...(rootIndex === undefined ? {} : { rootIndex }) });
		}
		setSlots(mounted);
		return () => {
			for (const slot of mounted) {
				if (slot.media) removeMediaMount(slot.mount);
				else slot.mount.remove();
			}
		};
	}, [blocks]);
	const cards = useMemo(() => slots.filter((slot) => slot.native).map(readNative), [slots]);
	const valid = useMemo(() => cards.filter((card) => "spec" in card), [cards]);
	const last = valid.at(-1);
	const complete = valid.length === blocks.filter((block) => block.interactive && block.native).length;
	const legacy = slots.find((slot) => !slot.native && !slot.media);
	const mediaSlots = useMemo(() => slots.filter(slot => slot.media), [slots]);
	return (
		<>
			<span hidden ref={anchor} />
			{mediaSlots.length > 0 && <MediaAnswer slots={mediaSlots} />}
			{slots.map((slot, index) => slot.media || slot.native ? null : createPortal(
				<LegacyView slot={slot} position={index + 1}>
					<Card snippet={slot.snippet} source={slot.source} collect={collect} />
				</LegacyView>,
				slot.mount,
				String(slot.block),
			))}
			{cards.map((card) =>
				"error" in card && createPortal(<span role="alert">{card.error}</span>, card.mount, String(card.block)),
			)}
			{last && createPortal(
				<NativeCards
					cards={valid}
					{...{ answerKey, composers, owner }}
					interactiveCount={last.interactiveCount}
					receiver={complete && legacy ? receiver : undefined}
				/>,
				last.mount,
				String(last.block),
			)}
			{legacy && owner === "legacy" && <LegacyReply snippet={legacy.snippet} {...{ answerKey, composers, receiver }} />}
		</>
	);
}

export default defineFacet((_host, self) => {
	requestForm(self, ActionApproval, ApprovalForm);
	preferenceSection(self, {
		name: "inline-media", title: messages.message("inlineMedia"), icon: ImageIcon,
		component: () => <InlineDisplaySettings surface="preferences" />,
	});
	const composers = new Set<ComposerButtonProps>();
	const drafts = new Map<ComposerButtonProps, Draft>();
	function Target(props: ComposerButtonProps) {
		const actions = Composer.useActions<MentionChip>();
		const anchor = useRef<HTMLSpanElement>(null);
		useLayoutEffect(() => {
			const element = anchor.current?.closest<HTMLElement>("[data-composer]");
			composers.add(props);
			if (element) drafts.set(props, { element, actions });
			return () => {
				composers.delete(props);
				drafts.delete(props);
			};
		}, [props, actions]);
		return <span hidden ref={anchor} />;
	}
	function Foot(props: AnswerFootProps) {
		const { answer, BuiltIn } = props;
		return (
			<>
				{/(?:`{3,}|~{3,})\s*(?:ui|genui(?:-media)?)\s*$/m.test(answer.markdown) && (
					<ReviewDrafts value={drafts}>
						<Cards key={answer.key} markdown={answer.markdown} answerKey={answer.key} composers={composers} />
					</ReviewDrafts>
				)}
				<BuiltIn {...props} />
			</>
		);
	}
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(AnswerFoot, Foot, { replaces: true })]);
	composerPart(self, { slot: "footer", part: genui.id("draft"), component: Target });
	self.contribute(SessionParts, [
		sidePart({
			token: MediaAccessPart,
			title: messages.message("mediaAccess"),
			icon: ImageIcon,
			component: MediaAccess,
		}),
		sidePart({
			token: gallery,
			title: messages.message("gallery"),
			icon: CodeIcon,
			component: () => <Gallery popup={usePopup()} />,
		}),
	]);
});
