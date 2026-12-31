import assert from "node:assert/strict";
import { BACKGROUND_CONTEXT as context, withTicks } from "@earendil-works/pi-roam/v1";
import { PHONE } from "@earendil-works/pi-roam/v1/testing";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { deliver } from "../v2/round.ts";
import { PrivateState } from "../v2/storage.ts";
import { startCard } from "./native-interaction.mjs";
import { answer, plan, rates, study } from "./review-contributions.mjs";

const monitor = "Monitor file · read only";
const press = (b, section, name) => b.evaluate(
	`[...${section}.querySelectorAll('button')].find(el=>el.textContent.trim()===${JSON.stringify(name)}).click()`,
);
const source = { kind: "analysis", title: "Costs", columns: rates.columns, rows: rates.rows };

async function reader(b, csv) {
	await b.evaluate(`(() => {
		const test = window.reader = { csv: ${JSON.stringify(csv)}, calls: [], resume: [] };
		async function step(name, result) {
			test.calls.push(name);
			if (test.hold === name) await new Promise(resolve => test.resume.push(resolve));
			return result;
		}
		window.showOpenFilePicker = () => step('picker', [{
			queryPermission: ({mode}) => step('permission', mode === 'read' ? 'granted' : 'denied'),
			getFile: () => step('file', new File([test.csv], test.name ?? 'data.csv', {type:test.name === 'test.json' ? 'application/json' : 'text/csv'})),
		}]);
	})()`);
}

async function finishLate(b) {
	const before = await b.evaluate("reader.calls.slice()");
	await b.evaluate(`new Promise(resolve => {
		reader.hold = ''; reader.resume.splice(0).forEach(fn=>fn());
		requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)));
	})`);
	assert.deepEqual(await b.evaluate("reader.calls"), before, "A retired read must not start another request");
	return before;
}

function withRecord(client, addr, kind, run) {
	return client.root(async ctx => {
		const conversation = await ctx.get(AgentConversation, addr);
		const { items } = await withTicks(conversation, "read").entries({ limit: 10, order: "ascending" }, ctx);
		const message = items.map(item => item.model?.[0]).find(m => m?.role === "assistant");
		const blocks = kind === "mixed" ? [[0, 1]] : [];
		const key = JSON.stringify([kind, addr.session, addr.conversation, `a:${message.timestamp}`, ...blocks]);
		const ref = await ctx.get(PrivateState, { key });
		(await ref.current.watch(ctx)).start(async () => {});
		let { value, revision } = ref.current.value;
		async function commit(before, next) {
			assert.equal(before, value);
			revision = await ref.save({ revision, value: next }, ctx);
			assert.ok(revision);
			value = next;
		}
		return run(value, commit, request => withTicks(conversation, "send").submit(request, ctx), revision);
	}, context);
}

export async function quietTyping(args) {
	const { wait, client } = args;
	const { steps } = plan;
	const { findings } = study;
	const review = await startCard(args, { kind: "plan", title: "Plan", steps }, { kind: "research", title: "Study", findings });
	const read = () => withRecord(client, review.addr, "mixed", (value, _commit, _submit, revision) => ({ value, revision }));
	const labelled = label => `[...${review.panel}.querySelectorAll('label')].find(el=>el.textContent.trim()===${JSON.stringify(label)})?.querySelector('textarea')`;

	async function type(card, field, text) {
		await wait(`${card.panel} && ${card.synced} && ${field}`);
		const result = await card.b.evaluate(`(() => {
			const panel = ${card.panel}, input = ${field};
			input.focus();
			input.select();
			for (const char of ${JSON.stringify(text)}) {
				document.execCommand("insertText", false, char);
				if (panel.innerText.includes("Saving…")) return "Saving…";
			}
			return panel.hasAttribute("data-draft-unsynced") ? input.value : "Not pending";
		})()`);
		assert.equal(result, text, `Quiet typing in ${field}`);
	}

	await type(review, labelled("Description for S1"), "Edit");
	await wait(review.synced);
	const { value, revision } = await read();
	assert.equal(revision, 1, "One private write for the entire edit");
	assert.equal(JSON.parse(value).fields["0:plan.edit.S1"], "Edit");
	for (const label of ["Note on S1", "Overall note", "Follow-up question for F1"]) {
		await type(review, labelled(label), "Check");
		await review.b.evaluate("document.activeElement.blur()");
	}
	await wait(review.synced);
	assert.equal((await read()).revision, 4);
	assert.deepEqual(await review.replies(), []);

	const card = await startCard(args, source, answer);
	await type(card, `${card.panel}.querySelector('[aria-label="Quantity (lessons)"]')`, "42");
	await wait(`${card.panel}.innerText.includes('$1,050')`);
	await card.click("Include Bay");
	await card.click("Add note on Bay");
	await type(card, `${card.panel}.querySelector('[aria-label="Note on Bay"]')`, "Confirm");
	await type(card, `${card.panel}.querySelector('[aria-label="Ask Pi"]')`, "Latest?");
	await card.click("Send reply");
	await wait(`${card.panel}?.innerText.includes('Submitted to Pi')`);
	const replies = await card.replies();
	assert.equal(replies.length, 1);
	assert.match(replies[0], /Note: Confirm/);
	assert.match(replies[0], /Latest\?/);
	console.log("Verified quiet draft typing, one write per edit and immediate Send with the latest text.");
}

export async function monitoring(args) {
	const { wait, client } = args;
	const { panel, b, click, button, replies, addr, synced } = await startCard(args, source, answer);
	await wait(panel);
	const csv = "School,Rate,Unrelated\nOak,42,Local only\nPine,57,Unreviewed";
	await reader(b, csv);
	await click("Pass");
	const costs = `${panel}.querySelector('section[aria-label="Costs"]')`;
	const values = `${panel}.querySelector('section[aria-label="Rates"]')`;
	for (const section of [costs, values]) {
		await b.evaluate(`${section}.querySelector('summary').click()`);
		await press(b, section, monitor);
		await wait(`${section}.innerText.includes('Live view')`);
	}
	await click("Include Oak");
	await press(b, costs, "Pause for review");
	await b.evaluate("reader.csv = 'School,Rate,Unrelated\\nOak,99,Updated'");
	await press(b, costs, "Check now");
	await wait(`${costs}.innerText.includes('Newer data available') && ${costs}.innerText.includes('Local only')`);
	await press(b, costs, "Keep snapshot & disconnect");
	await wait(`!${costs}.innerText.includes('Check now') && ${costs}.innerText.includes('Local only')`);
	await press(b, values, "Check now");
	await wait(`${values}.innerText.includes('Rate: 99') && ${values}.innerText.includes('Rate: 42')`);
	await b.evaluate("reader.hold = 'file'");
	await press(b, values, "Check now");
	await wait("reader.resume.length===1");
	await press(b, values, "Keep snapshot & disconnect");
	await wait(`!${values}.innerText.includes('Check now')`);
	await finishLate(b);
	await press(b, values, monitor);
	await wait(`${values}.innerText.includes('Live view')`);
	await b.evaluate("reader.hold = 'file'");
	await press(b, values, "Check now");
	await wait("reader.resume.length===1");
	await b.evaluate("reader.hold = 'picker'");
	await press(b, costs, monitor);
	await wait(`reader.resume.length===2 && ${synced} && !${button("Send reply")}.disabled`);
	await click("Send reply");
	await wait(`${panel}?.innerText.includes('Submitted to Pi')`);
	const stopped = await finishLate(b);
	await click("Review details");
	const exact = "Pricing review\nQ1: Pass\nSnapshot · Rates · Oak · Rate: 42";
	assert.deepEqual(await replies(), [exact]);
	assert.doesNotMatch(await b.evaluate(`${panel}.textContent`), /Pine|Local only|Updated|Rate: 99|Monitor file/);
	await click("Revise");
	await wait(`${synced} && ${values}.innerText.includes('Rate: 42') && !${panel}.innerText.includes('Check now')`);
	assert.deepEqual(await b.evaluate("reader.calls"), stopped);
	await b.evaluate(`${values}.querySelector('summary').click()`);
	await press(b, values, monitor);
	await wait(`${values}.innerText.includes('Live view')`);
	await b.evaluate("reader.hold = 'permission'");
	await press(b, values, "Check now");
	await wait("reader.resume.length===1");
	await withRecord(client, addr, "mixed", async (value, commit) => {
		const mixed = { kind: "mixed", title: "Combined reply", parts: [source, answer].map((spec, block) => ({ spec, block })) };
		await assert.rejects(deliver(mixed, value, commit, async () => {
			throw new Error("unconfirmed");
		}), /unconfirmed/);
	});
	await wait(`${panel}.innerText.includes('Delivery unconfirmed')`);
	const reserved = await finishLate(b);
	assert.equal(await b.evaluate(`${panel}.querySelector('input,select,textarea')`), null);
	assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Reply preview"]').textContent`), `Revision 1 · Combined reply\n${exact}`);
	await click("Retry");
	await wait(`${panel}.innerText.includes('Submitted to Pi')`);
	await click("Review details");
	await new Promise(resolve => setTimeout(resolve, 61000));
	assert.deepEqual(await b.evaluate("reader.calls"), reserved, "No file requests during two refresh intervals");
	assert.deepEqual(await replies(), [exact, `Revision 1 · Combined reply\n${exact}`]);
	console.log("Verified disconnect, send, revise, uncertain delivery, late picker and reads, and no reads over two 30-second intervals.");
}

export async function analysisState(args) {
	const { wait } = args;
	const columns = ["School", "Cost", "Region", "Description"];
	const data = (n, label = "School") => [columns.join(","), ...Array.from({ length: n }, (_, i) =>
		[`${label} ${Math.min(i, 9)}`, i === 0 ? "70368744177664.5" : 1, "School 9", `Record ${i + 1}`].join(","),
	)].join("\n");
	const { b, panel, fill, synced, click, button, replies } = await startCard(args,
		{ ...source, columns, rows: [["Original", 1, "North", "Original record"]] });
	await b.size({ ...PHONE, width: 320, height: 780 });
	await wait(`${panel}?.querySelector('summary')`);
	await reader(b, data(40));
	await click("Expand");
	await click("Back to chat");
	await wait(`!${panel}.matches(":modal")`);
	const details = name => b.evaluate(`[...${panel}.querySelectorAll('summary')].find(el=>el.textContent.startsWith('${name}')).click()`);
	await details("Snapshot");
	await click(monitor);
	await wait(`${panel}.innerText.includes('Live view')`);
	await details("Pivot, filter");
	const input = name => `[...${panel}.querySelectorAll('label')].find(el=>el.textContent.startsWith('${name}'))?.querySelector('input')`;
	const filter = `${panel}.querySelector('input[aria-label="Filter text"]')`;
	const formula = input("Formula");
	const command = input("Change this view");
	const drafts = async () => b.evaluate(`[${formula}?.value,${filter}.value,${command}.value]`);
	const selector = label => `[...${panel}.querySelectorAll('select')].find(el=>el.parentElement.textContent.startsWith('${label}'))`;
	const select = async (label, value) => {
		const field = selector(label);
		await b.evaluate(`(() => { const el=${field}; el.focus(); el.value='${value}'; el.dispatchEvent(new Event('change',{bubbles:true})); })()`);
		await wait(`${field}.value==='${value}' && ${synced}`);
		assert.ok(await b.evaluate(`${field}===document.activeElement`), `Focus lost on ${label}`);
	};
	const chart = `${panel}.querySelector('[aria-label^="Pivot chart"]')`;
	const records = `${panel}.querySelector('[aria-label="Exact records"]')`;
	const first = `${records}.querySelector('input[aria-label="Include record 1 in Ask Pi"]')`;
	const bar = `${chart}.querySelector('button')`;
	async function space() {
		for (const type of ["keyDown", "keyUp"]) {
			await b.call("Input.dispatchKeyEvent", { type, key: " ", code: "Space", windowsVirtualKeyCode: 32 });
		}
	}
	for (const target of [first, bar]) {
		await b.evaluate(`${target}.focus()`);
		await refresh(data(40));
		assert.ok(await b.evaluate(`${target}===document.activeElement`), "Same checks keep focus");
		const changed = target === first ? data(40).replace("Record 1", "Different row") : data(40, "Different school");
		await refresh(changed);
		await space();
		assert.ok(await b.evaluate(`!${first}.checked && !${panel}.innerText.includes('records included')`), "Space cannot include a new row");
		assert.ok(await b.evaluate(`!${chart}.querySelector('[aria-pressed=true]')`), "Space cannot select a new group");
		await refresh(data(40));
	}
	const edits = ["[Cost] * 3", "Unapplied", "group by Region"];
	for (const [i, field] of [formula, filter, command].entries()) await fill(field, edits[i]);
	await select("Sort by", "School");
	assert.deepEqual(await drafts(), edits);
	await details("Private views");
	await fill(`${panel}.querySelector('[aria-label="View name"]')`, "Applied");
	await click("Save view");
	await wait(`${panel}.innerText.includes('Saved views')`);
	await click("Clear filter");
	await wait(synced);
	assert.deepEqual(await drafts(), [edits[0], "", edits[2]]);
	await click("Undo");
	await wait(synced);
	assert.equal(await b.evaluate(`${selector("Sort by")}.value`), "", "Clearing an unapplied filter preserves Undo");
	await select("Sort by", "School");
	await fill(filter, edits[1]);
	await fill(command, "clear filter");
	await click("Apply change");
	await wait(synced);
	assert.deepEqual(await drafts(), [edits[0], "", ""]);
	await click("Undo");
	await wait(synced);
	assert.equal(await b.evaluate(`${selector("Sort by")}.value`), "", "The equivalent command also preserves Undo");
	await fill(command, edits[2]);
	await select("Sort by", "School");
	await click("Calculate");
	await wait(`${synced} && ${panel}.innerText.includes('sum of [Cost] * 3')`);
	await click("Undo");
	await wait(synced);
	assert.deepEqual(await drafts(), ["", "", edits[2]]);
	await fill(filter, "Another draft");
	await click("Restore applied settings");
	assert.deepEqual(await drafts(), ["", "", ""]);
	await fill(formula, "[Cost] * 2");
	await click("Calculate");
	await wait(synced);
	await select("Saved views", "analysis:Applied");
	await click("Apply view");
	await wait(`${synced} && ${panel}.innerText.includes('40 of 40 records')`);
	assert.deepEqual(await drafts(), ["", "", ""]);
	await select("Aggregate", "money");
	const selected = `${chart}.querySelector('[aria-pressed=true]')`;
	const ninth = `[...${chart}.querySelectorAll('button')].find(el=>el.innerText.startsWith('School 9'))`;
	await press(b, chart, "Next");
	await b.evaluate(`${ninth}.click()`);
	for (let i = 0; i < 2; i++) await press(b, `${records}.nextElementSibling`, "Next");
	await wait(`${selected} && ${records}.innerText.includes('Record 34')`);
	await fill(command, edits[2]);
	await b.evaluate(`${records}.scrollLeft = 75`);
	const left = await b.evaluate(`${records}.scrollLeft`);
	assert.ok(left > 0);
	async function refresh(csv) {
		const summary = `${panel}.querySelector('summary').textContent`;
		const before = await b.evaluate(summary);
		await b.evaluate(`reader.csv=${JSON.stringify(csv)}`);
		await click("Check now");
		await wait(`${summary}!==${JSON.stringify(before)}`);
	}
	await refresh(data(40));
	assert.ok(await b.evaluate(`${selected} && ${chart}.innerText.includes('9–10 of 10') && ${panel}.innerText.includes('25–31 of 31')`));
	assert.ok(await b.evaluate(`${command}===document.activeElement && ${command}.value==='${edits[2]}'`));
	assert.equal(await b.evaluate(`${records}.scrollLeft`), left);
	assert.match(await b.evaluate(`${panel}.innerText`), /70368744177703\.50/);
	await refresh(data(23));
	await wait(`${selected} && ${panel}.innerText.includes('13–14 of 14') && ${records}.innerText.includes('Record 22')`);
	await refresh(data(4));
	await wait(`!${selected} && ${chart}.innerText.includes('School 0') && ${records}.innerText.includes('Record 1')`);
	await refresh(data(40));
	assert.equal(await b.evaluate(`${panel}.innerText.includes('Show all matches')`), false);
	await press(b, chart, "Next");
	await b.evaluate(`${ninth}.click()`);
	await select("Group by", "Region");
	assert.equal(await b.evaluate(`!!${selected}`), false, "The same label in another column is a different group");
	const changed = type => JSON.stringify({
		...source, columns, sourceKind: "query", source: "Schools", asOf: type,
		rows: [["West", 10, type === "number" ? 1 : "1", "One"], ["East", 20, 2, "Two"]],
	});
	await b.evaluate(`reader.name='test.json';reader.csv=${JSON.stringify(changed("number"))}`);
	await click(monitor);
	await wait(`${records}.innerText.includes('West')`);
	await b.evaluate(`[...${chart}.querySelectorAll('button')].find(el=>el.innerText.startsWith('1 ')).click()`);
	await wait(`${selected} && !${records}.innerText.includes('East')`);
	await refresh(changed("text"));
	await wait(`!${selected} && ${records}.innerText.includes('East')`);
	await fill(filter, "Private filter");
	await b.evaluate(`reader.name='data.csv';reader.csv=${JSON.stringify(data(40, "Replacement"))}`);
	await click(monitor);
	await wait(`${records}.innerText.includes('Replacement')`);
	assert.deepEqual(await drafts(), [null, "", ""]);
	await select("Aggregate", "sum");
	for (const [i, field] of [formula, filter, command].entries()) await fill(field, edits[i]);
	await click("Include view settings");
	await fill(`${panel}.querySelector('textarea[aria-label="Ask Pi"]')`, "Check totals.");
	await wait(`${synced} && !${button("Send reply")}.disabled`);
	const exact = await b.evaluate(`${panel}.querySelector('[aria-label="Reply preview"]').textContent`);
	assert.match(exact, /^Costs\nSnapshot: [^\n]+\nsum of \[Cost\] · group by Region · sort by School ascending\nCheck totals\.$/);
	await click("Send reply");
	await wait(`${panel}?.innerText.includes('Submitted to Pi')`);
	assert.deepEqual(await replies(), [exact]);
	console.log("Verified draft isolation, applied settings, identical refresh, exact CSV, pagination, group and source changes.");
}

export async function monitoringConflict(args) {
	const { t, wait } = args;
	const { panel, b, button, click, addr, synced, replies } = await startCard(args, answer);
	await wait(panel);
	await reader(b, "School,Rate,Unrelated\nLocal row,42,Not included");
	await click("Pass");
	const values = `${panel}.querySelector('section[aria-label="Rates"]')`;
	await b.evaluate(`${values}.querySelector('summary').click()`);
	await press(b, values, monitor);
	await wait(`${values}.innerText.includes('Live view')`);
	await click("Add note");
	const note = `${panel}.querySelector('[aria-label="Note for Q1"]')`;
	await wait(`${note} && ${synced}`);
	await b.evaluate("reader.hold='permission'");
	await press(b, values, "Check now");
	await wait("reader.resume.length===1");
	const local = "Private wording from this device";
	const exact = "Pricing review\nQ1: Pass";
	const second = await t.server.client(t.as, context);
	await withRecord(second, addr, "answer", async (value, commit) => {
		await b.evaluate(`${note}.focus()`);
		await b.call("Input.insertText", { text: local });
		assert.ok(await b.evaluate(`${note}.value===${JSON.stringify(local)} && !(${synced})`));
		await assert.rejects(deliver(answer, value, commit, async () => { throw new Error("unconfirmed"); }), /unconfirmed/);
	});
	await wait(`${panel}.innerText.includes('another device') || ${panel}.innerText.includes('Delivery unconfirmed')`);
	const stopped = await finishLate(b);
	assert.equal(await b.evaluate(`${panel}.querySelector('[aria-label="Reply preview"]').textContent`), exact);
	assert.ok(await b.evaluate(`${button("Retry")}.disabled && !${panel}.querySelector('input,textarea,select')`));
	assert.doesNotMatch(await b.evaluate(`${panel}.textContent`), /Local row|Private wording/);
	await click("Show unsynced edits");
	await wait(`${panel}.innerText.includes('${local}')`);
	await click("Hide unsynced edits");
	assert.deepEqual(await replies(), []);
	await withRecord(second, addr, "answer", (value, commit, submit) => deliver(answer, value, commit, submit));
	await wait(`${panel}.innerText.includes('Submitted to Pi')`);
	await click("Review details");
	assert.equal(await b.evaluate(`${panel}.querySelector('pre').textContent`), exact);
	assert.ok(await b.evaluate(`${button("Revise")}.disabled && !${panel}.querySelector('input,textarea,select')`));
	assert.doesNotMatch(await b.evaluate(`${panel}.textContent`), /Local row|Private wording/);
	assert.equal(await b.evaluate(`${panel}.innerText.includes('Show unsynced edits')`), false);
	await click("Collapse");
	await new Promise(resolve => setTimeout(resolve, 61000));
	assert.deepEqual(await b.evaluate("reader.calls"), stopped);
	await b.size({ ...PHONE, width: 320 });
	await wait(`${panel}?.innerText.includes('Show unsynced edits')`);
	await click("Show unsynced edits");
	await wait(`${panel}.innerText.includes('${local}')`);
	assert.deepEqual(await replies(), [exact]);
	console.log("Verified a second client's reservation and receipt lock an unsynced editor without losing its private note or reading the file.");
}

export async function failedReservation(args) {
	const { t, wait } = args;
	const { b, panel, click, addr, synced, replies, fill, button } = await startCard(args, source, answer);
	await wait(panel);
	await reader(b, "School,Rate,Unrelated\nLocal row,42,Only here");
	await click("Pass");
	await wait(synced);
	const costs = `${panel}.querySelector('section[aria-label="Costs"]')`;
	const values = `${panel}.querySelector('section[aria-label="Rates"]')`;
	for (const section of [costs, values]) {
		await b.evaluate(`${section}.querySelector('summary').click()`);
		await press(b, section, monitor);
		await wait(`${section}.innerText.includes('Live view')`);
	}
	await b.evaluate(`[...${costs}.querySelectorAll('summary')].find(el=>el.innerText.startsWith('Pivot, filter')).click()`);
	const filter = `${costs}.querySelector('input[aria-label="Filter text"]')`;
	await fill(filter, "Unapplied");
	await wait(`${synced} && !${button("Send reply")}.disabled`);
	await b.evaluate("reader.hold='permission'");
	for (const section of [costs, values]) await press(b, section, "Check now");
	await wait("reader.resume.length===2");
	const second = await t.server.client(t.as, context);
	await b.evaluate(`(() => {
		const send=WebSocket.prototype.send, writes=[];
		WebSocket.prototype.send=function(data){writes.push(()=>send.call(this,data))};
		window.releaseWrites=()=>{WebSocket.prototype.send=send;writes.forEach(write=>write())};
	})()`);
	try {
		await click("Send reply");
		await wait(`${panel}.innerText.includes('Sending…')`);
		await finishLate(b);
		await withRecord(second, addr, "mixed", async (value, commit) => {
			const incoming = JSON.parse(value);
			incoming.fields["1:note:Q1"] = "Check this first";
			await commit(value, JSON.stringify(incoming));
		});
		assert.ok(await b.evaluate(`!!${costs}.closest('[inert]') && !!${values}.closest('[inert]')`));
	} finally {
		await b.evaluate("window.releaseWrites()");
	}
	await wait(`${panel}.innerText.includes('Draft changed elsewhere')`);
	assert.deepEqual(await replies(), []);
	assert.equal(await b.evaluate(`${filter}?.value`), "Unapplied");
	for (const section of [costs, values]) {
		assert.ok(await b.evaluate(`${section}.innerText.includes('Local row') && !${section}.closest('[inert]')`));
		await press(b, section, "Check now");
	}
	await wait("reader.calls.filter(step=>step==='file').length===4");
	assert.deepEqual(await replies(), []);
	console.log("Verified a rejected reservation preserves both file snapshots and unapplied edits without reading while busy.");
}
