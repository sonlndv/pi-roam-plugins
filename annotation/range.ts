export type Passage = { start: number; end: number; exact: string; quote: string };

function crossesFoot(article: HTMLElement, range: Range): boolean {
	for (const foot of article.querySelectorAll("[data-transcript-answer-foot]")) {
		if (range.intersectsNode(foot)) return true;
	}
	return false;
}

// Raw UTF-16 offsets survive markup rewraps and distinguish repeated text; the selection supplies display line breaks.
export function capture(article: HTMLElement, selection: Selection): Passage | null {
	if (selection.rangeCount !== 1) return null;
	const range = selection.getRangeAt(0);
	if (
		range.collapsed ||
		!article.contains(range.startContainer) ||
		!article.contains(range.endContainer) ||
		crossesFoot(article, range)
	)
		return null;

	const exact = range.toString();
	const quote = selection.toString();
	if (!exact || !quote.trim()) return null;

	const prefix = article.ownerDocument.createRange();
	prefix.selectNodeContents(article);
	prefix.setEnd(range.startContainer, range.startOffset);
	const start = prefix.toString().length;
	return { start, end: start + exact.length, exact, quote };
}

export function restore(article: HTMLElement, p: Passage): Range | null {
	if (
		!Number.isSafeInteger(p.start) ||
		!Number.isSafeInteger(p.end) ||
		p.start < 0 ||
		p.end <= p.start ||
		p.end - p.start !== p.exact.length
	)
		return null;

	const doc = article.ownerDocument;
	const walker = doc.createTreeWalker(article, NodeFilter.SHOW_TEXT);
	const range = doc.createRange();
	let offset = 0;

	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		const next = offset + (node as Text).length;
		if (offset <= p.start && p.start < next) {
			range.setStart(node, p.start - offset);
		}
		if (offset < p.end && p.end <= next) {
			range.setEnd(node, p.end - offset);
			return range.toString() === p.exact && !crossesFoot(article, range) ? range : null;
		}
		offset = next;
	}
	return null;
}
