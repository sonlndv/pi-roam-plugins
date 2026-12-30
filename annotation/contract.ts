import { arr, int, method, obj, oneOf, opt, Session, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { self } from "./plugin.ts";

export const inputLimit = 128_000;
const message = obj({ role: oneOf("user", "assistant"), content: str({ min: 1, max: inputLimit }) });
export type Message = Static<typeof message>;
const text = str({ max: 128_000 });
const result = obj({
	status: oneOf("done", "unavailable", "invalid", "timeout", "length", "busy", "stale", "failed"),
	text,
});
export type Answer = Static<typeof result>;

export const uid = str({ min: 36, max: 36, pattern: "^[a-f0-9-]+$" });
export const questionFields = {
	id: uid,
	question: str({ min: 1, max: inputLimit, pattern: "\\S" }),
	quote: opt(str({ max: 16000 })),
};
export const turnSchema = obj({ ...questionFields, answer: opt(text) });
export type Turn = Static<typeof turnSchema>;
export const summary = obj({ id: uid, title: str(), preview: str(), updated: int() });
export type Summary = Static<typeof summary>;
export const Library = self.remote("library", {
	version: 1,
	params: { session: SessionId, conversation: ConversationKey },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		list: method(obj({}), arr(summary)),
		read: method(obj({ id: uid }), arr(turnSchema)),
		remove: method(obj({ id: uid, expected: int() }), oneOf("deleted", "stale")),
	},
	ticks: { send: { gives: ["list", "read", "remove"] } },
});

// Each call holds its own progress stream; no shared transcript or replay endpoint.
export const SideChat = self.remote("ask-thread", {
	version: 1,
	params: { session: SessionId, conversation: ConversationKey, request: str({ min: 36, max: 36 }) },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: { progress: text },
	methods: {
		ask: method(
			obj({ id: uid, expected: int({ min: 0 }), turn: obj(questionFields), parent: str({ max: 64000 }) }),
			result,
		),
	},
	ticks: { send: { gives: ["progress", "ask"] } },
});
