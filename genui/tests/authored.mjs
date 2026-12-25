import assert from "node:assert/strict";
import worker from "../worker.ts";

// Script only the model's choice of arguments. Use the installed extension's
// public guide and tool result, not a second JSON serializer, for the answer.
export function extension() {
	let guide;
	worker.setup(
		{},
		{
			contribute: (_, [value]) => {
				guide = value;
			},
		},
	);
	return guide;
}

export async function authored({ kind, ...args }) {
	const guide = extension();
	const name = `son__genui__${kind}`;
	assert.ok((await guide.sections[0].render({})).includes(name), `Missing guidance for ${name}`);
	const tool = guide.tools.find((tool) => tool.name === name);
	const { structuredOutput } = await tool.execute(tool.prepareArguments(args));
	const block = structuredOutput.match(/```genui\n[^\n]+\n```$/);
	assert.ok(block, `No single copyable fence from ${name}`);
	return block[0];
}
