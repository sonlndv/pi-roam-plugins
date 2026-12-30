import { num, obj, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { defineMentionType } from "@earendil-works/pi-roam/v1/mentions";
import { uid } from "./contract.ts";
import { self } from "./plugin.ts";

export const limit = 16000;
const schema = obj({
	session: str({ min: 1, max: 128 }),
	conversation: str({ min: 1, max: 128 }),
	messageId: str({ min: 1, max: 160 }),
	start: num(),
	end: num(),
	exact: str({ min: 1, max: limit }),
	quote: str({ min: 1, max: limit }),
	note: str({ max: 2000 }),
});
export type Citation = Static<typeof schema>;
export const citation = defineMentionType(self.id("citation"), schema);
export function short(text: string) {
	const s = text.trim().replace(/\s+/g, " ");
	return s.length > 54 ? `${s.slice(0, 53).toWellFormed()}…` : s;
}

export const linkSchema = obj({ session: SessionId, conversation: ConversationKey, id: uid, through: uid });
export type Link = Static<typeof linkSchema>;
export const sideLink = defineMentionType(self.id("side-link"), linkSchema);
