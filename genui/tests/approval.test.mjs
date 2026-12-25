import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { expect, test } from "vitest";
import { ActionApproval, actionArguments, approvalDecision } from "../v2/approval.ts";
import { ApprovalForm } from "../v2/approval-form.tsx";

const input = {
	tool: "fixture__post",
	argumentsJson: '{"target":"fixture #7","version":3}',
	action: "Post the test notice",
	scope: "Fixture account, channel #7",
	consequences: "One message is added to the channel",
};
const form = { input, canAnswer: true, status: "open" };
const render = (changes) => renderToStaticMarkup(createElement(ApprovalForm, { ...form, ...changes }));

test("permission is a live native request, not a choice or a chat reply", () => {
	expect(ActionApproval).toMatchObject({ raisedBy: "agents", workerRaise: true, notice: false, atLeast: "admin" });
	expect(approvalDecision("resolved", { decision: "approve" })).toBe("approve");
	for (const [status, value] of [
		["open", { decision: "approve" }], ["expired", { decision: "approve" }],
		["declined", { decision: "approve" }], ["resolved", "Approve & proceed"],
		["resolved", { allow: true }], ["closed", { decision: "approve" }],
	]) expect(approvalDecision(status, value)).toBeUndefined();
	for (const decision of ["defer", "discuss"]) expect(approvalDecision("resolved", { decision })).toBe(decision);
});

test("action, scope, consequences and exact tool precede explicit buttons; none is preselected", () => {
	const markup = render();
	const button = markup.indexOf("Approve &amp; proceed");
	for (const label of ["Action:", "Scope:", "Consequences:", input.tool, "Exact tool arguments", "Fixture account"])
		expect(markup.indexOf(label)).toBeGreaterThanOrEqual(0), expect(markup.indexOf(label)).toBeLessThan(button);
	for (const label of ["Reject", "Decide later", "Discuss only"]) expect(markup).toContain(label);
	expect(markup).not.toMatch(/autofocus|checked|<form|type="submit"/i);
	for (const changes of [{ canAnswer: false }, { refreshing: true }, { status: "expired" }, { status: "resolved" }])
		expect(render(changes)).not.toContain("Approve &amp; proceed");
});

test("only a concrete JSON object can be sent to a namespaced action tool", () => {
	expect(actionArguments(input)).toEqual({ target: "fixture #7", version: 3 });
	for (const argumentsJson of ["[]", "null", '{"x":1e309}', '{"x":9007199254740993}', '{"x":{"__proto__":{}}}'])
		expect(() => actionArguments({ ...input, argumentsJson })).toThrow();
	expect(() => actionArguments({ ...input, tool: "son__genui__approve_action" })).toThrow();
});
