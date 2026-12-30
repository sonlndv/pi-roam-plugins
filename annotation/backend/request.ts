import { inputLimit, type Message, type Turn } from "../contract.ts";

function question(turn: Turn): Message {
	return {
		role: "user",
		content: (turn.quote ? `<excerpt>${JSON.stringify(turn.quote)}</excerpt>\n` : "") + turn.question,
	};
}
export function request(parent: string, past: Turn[], turn: Turn) {
	const prefix = `<main-context>${JSON.stringify(parent)}</main-context>\n`;
	const messages = [question(turn)];
	let room = inputLimit - prefix.length - messages[0].content.length;
	if (room < 0) return null;
	for (const pair of past.toReversed()) {
		if (!pair.answer) continue;
		const user = question(pair);
		room -= user.content.length + pair.answer.length;
		if (room < 0 || messages.length >= 63) break;
		messages.unshift(user, { role: "assistant", content: pair.answer });
	}
	messages[0].content = prefix + messages[0].content;
	return messages;
}
