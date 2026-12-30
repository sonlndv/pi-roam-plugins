import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { type RefObject, useLayoutEffect, useState } from "react";
import { type Citation, limit } from "./citation.ts";
import { capture, restore } from "./range.ts";

function findColumn(node: HTMLElement, key: string) {
	for (let parent = node.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
		const region = parent.querySelector<HTMLElement>(":scope > [data-transcript]");
		if (region) return region.dataset.transcript === key ? parent : null;
	}
	return null;
}
export function useColumn(button: RefObject<HTMLElement | null>, key: string, visible: boolean) {
	const [column, set] = useState<HTMLElement | null>(null);
	useLayoutEffect(() => {
		const node = button.current;
		if (!node || !visible) return;
		const locate = () => {
			const next = findColumn(node, key);
			set(next);
			return next;
		};
		if (locate()) return;
		const observer = new MutationObserver(() => {
			if (locate()) observer.disconnect();
		});
		observer.observe(node.closest("[data-main-foot]")?.parentElement?.parentElement?.parentElement ?? node, {
			childList: true,
			subtree: true,
		});
		return () => observer.disconnect();
	}, [button, key, visible]);
	return column;
}

const answer = 'article[data-transcript-answer="final"]';
export function sourceRange(column: HTMLElement, source: Citation, where: MentionWhere) {
	if (source.session !== where.session || source.conversation !== where.conversation) return null;
	const article = column.querySelector<HTMLElement>(
		`:scope > [data-transcript] [data-row-key="${CSS.escape(source.messageId)}"] ${answer}`,
	);
	return article ? restore(article, source) : null;
}
type Picked = { range: Range; source: Citation; rect: DOMRect };
export function useSelection(column: HTMLElement | null, enabled: boolean, where: MentionWhere) {
	const [selected, set] = useState<Picked | null>(null);
	const { session, conversation } = where;
	useLayoutEffect(() => {
		const transcript = column?.querySelector(":scope > [data-transcript]");
		if (!transcript || !enabled || !session || !conversation) {
			set(null);
			return;
		}
		let dragging = false,
			frame = 0;
		const update = () => {
			frame = 0;
			const selection = document.getSelection();
			if (dragging || !selection?.rangeCount || selection.isCollapsed) return set(null);
			const range = selection.getRangeAt(0);
			const node = range.startContainer;
			const article = (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(answer);
			const messageId = article?.closest<HTMLElement>("[data-row-key]")?.dataset.rowKey;
			if (!article || !messageId || !transcript.contains(article)) return set(null);
			const passage = capture(article, selection);
			if (!passage || Math.max(passage.exact.length, passage.quote.length) > limit) return set(null);
			const rect = range.getBoundingClientRect();
			const box = transcript.getBoundingClientRect();
			if (rect.bottom <= box.top || rect.top >= box.bottom) return set(null);
			set({ range: range.cloneRange(), rect, source: { ...passage, messageId, conversation, session, note: "" } });
		};
		const schedule = () => {
			if (!frame && !dragging) frame = requestAnimationFrame(update);
		};
		const start = () => {
			dragging = true;
			set(null);
		};
		const end = () => {
			if (dragging) {
				dragging = false;
				schedule();
			}
		};
		const key = (event: KeyboardEvent) => {
			if (event.key === "Escape") set(null);
		};
		const controller = new AbortController();
		const signal = controller.signal;
		transcript.addEventListener("pointerdown", start, { signal });
		document.addEventListener("pointerup", end, { signal });
		document.addEventListener("pointercancel", end, { signal });
		document.addEventListener("selectionchange", schedule, { signal });
		document.addEventListener("keydown", key, { signal });
		transcript.addEventListener("scroll", schedule, { capture: true, passive: true, signal });
		window.addEventListener("resize", schedule, { signal });
		return () => {
			controller.abort();
			cancelAnimationFrame(frame);
		};
	}, [column, enabled, session, conversation]);
	return [
		selected,
		() => {
			set(null);
			document.getSelection()?.removeAllRanges();
		},
	] as const;
}
export function useMark(range: Range | null) {
	useLayoutEffect(() => {
		if (!range || !CSS.highlights) return;
		const name = "son-citation";
		const mark = CSS.highlights.get(name) ?? new Highlight();
		mark.add(range);
		CSS.highlights.set(name, mark);
		return () => {
			mark.delete(range);
			if (!mark.size && CSS.highlights.get(name) === mark) CSS.highlights.delete(name);
		};
	}, [range]);
}
