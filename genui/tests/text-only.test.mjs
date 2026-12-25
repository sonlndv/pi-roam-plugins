import { expect, test } from "vitest";
import { inputDraft } from "@earendil-works/pi-roam/v1/harness";
import { InboxDoc, LiveDoc } from "@earendil-works/pi-roam/v1/worker";
import { extension } from "./authored.mjs";

// Regression: ISSUE-005 — explicit English and Vietnamese opt-outs triggered formatting continuations.
function askChoice(input) {
	const { onYield } = extension().hooks.find((hook) => hook.handlers.onYield).handlers;
	const { content, entry } = inputDraft({ kind: "person", person: "p1", name: "Son" }, input, []);
	const api = {
		conversationId: 1,
		taskId: 20,
		async snapshot(doc) {
			if (doc === LiveDoc) return { run: { taskId: 20, first: 1, inputs: [1] } };
			if (doc === InboxDoc) return { items: [] };
		},
		async entries() {
			return { items: [{ ...entry, id: 1, model: [{ role: "user", content }] }] };
		},
	};
	const answer = { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "Monthly or annual?" }] };
	return onYield(answer, api, {});
}

test.each([
	"Only use text. No buttons.",
	"Only use text.",
	"No buttons.",
	"Please only use text.",
	"No buttons please.",
	"Please do not use buttons.",
	"Chỉ trả lời bằng văn bản, không dùng giao diện tương tác.",
	"Chỉ trả lời bằng chữ.",
	"Chỉ trả lời bằng văn bản.",
	"Không dùng giao diện tương tác.",
	"Vui lòng chỉ trả lời bằng văn bản.",
	"Vui lòng không dùng giao diện tương tác.",
])("a decision question stays in prose when asked: %s", async (input) => {
	expect(await askChoice(input)).toBeUndefined();
});

test.each([
	"Why are there no buttons on the form?",
	"Only use text messages for notifications.",
	"Ứng dụng nào không dùng giao diện tương tác?",
	"Chỉ trả lời bằng chữ số.",
])("a mention of text or controls does not opt out of a decision card: %s", async (input) => {
	expect((await askChoice(input))?.kind).toBe("continue");
});
