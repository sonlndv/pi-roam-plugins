import type { Turn } from "./contract.ts";

export function beginTurn(turns: Turn[], expected: number, question: Turn): Turn[] | null {
	if (expected !== turns.length || question.answer !== undefined) return null;
	if (turns.some((turn) => turn.id === question.id)) return null;
	return [...turns, question];
}

export function finishTurn(turns: Turn[], id: string, answer: string): Turn[] | null {
	const tail = turns[turns.length - 1];
	if (!tail || tail.id !== id || tail.answer !== undefined || !answer.trim()) return null;
	return [...turns.slice(0, -1), { ...tail, answer }];
}

function completed(turn: Turn): boolean {
	return Boolean(turn.answer?.trim());
}

export function through(turns: Turn[], id: string): Turn[] | null {
	if (!id.trim()) return null;
	const index = turns.findIndex((turn) => turn.id === id);
	const boundary = turns[index];
	if (!boundary || !completed(boundary)) return null;
	if (turns.some((turn, i) => i > index && turn.id === id)) return null;
	return turns.slice(0, index + 1).filter(completed);
}

export function referencePage(turns: Turn[], boundary: string, start: number) {
	const visible = through(turns, boundary);
	if (!visible) return null;
	const text = JSON.stringify(visible.map(({ question, quote, answer }) => ({ question, quote, answer })));
	let end = Math.min(text.length, start + 12000);
	if (end < text.length && /[\uD800-\uDBFF]/.test(text.charAt(end - 1))) end--;
	return { reference: text.slice(start, end), next: end < text.length ? end : null };
}
