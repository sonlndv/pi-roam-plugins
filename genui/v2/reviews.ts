import { indentLines } from "./reply-lines.ts";
import type { Fields, Plan, Reply, Research, Step } from "./types.ts";

function distinctIds(items: { id: string }[]): boolean {
	const seen = new Set<string>();
	for (const { id } of items) {
		if (!id || id !== id.trim() || /[\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u.test(id)) return false;
		const key = id.normalize().replace(/\s+/gu, " ");
		if (seen.has(key)) return false;
		seen.add(key);
	}
	return true;
}

function validateSteps(steps: Step[]): string | undefined {
	if (!distinctIds(steps)) return "Use distinct, single-line step IDs.";
	const byId = new Map(steps.map((step) => [step.id, step]));
	const visiting = new Set<string>();
	const done = new Set<string>();
	function visit(id: string): string | undefined {
		if (done.has(id)) return;
		if (visiting.has(id)) return `Circular prerequisite at ${id}.`;
		const step = byId.get(id);
		if (!step) return `Unknown prerequisite: ${id}.`;
		if (!step.title.trim()) return `Provide a title for step ${id}.`;
		const dependencies = step.dependsOn ?? [];
		if (new Set(dependencies).size !== dependencies.length) return `Duplicate prerequisite on ${id}.`;
		visiting.add(id);
		for (const dependency of dependencies) {
			const error = visit(dependency);
			if (error) return error;
		}
		visiting.delete(id);
		done.add(id);
	}
	for (const step of steps) {
		const error = visit(step.id);
		if (error) return error;
	}
}

export function validatePlan(spec: Plan): string | undefined {
	return validateSteps(spec.steps) ?? validateSteps(spec.previous ?? []);
}

function changed(step: Step, previous: Step): boolean {
	const dependencies = new Set(previous.dependsOn);
	return (
		step.title !== previous.title ||
		step.detail !== previous.detail ||
		(step.dependsOn?.length ?? 0) !== dependencies.size ||
		!!step.dependsOn?.some((id) => !dependencies.has(id))
	);
}

function included(fields: Fields, step: Step): boolean {
	return (fields[`plan.include.${step.id}`] ?? "yes") === "yes";
}

export function planRows(spec: Plan, fields: Fields) {
	const prior = new Map(spec.previous?.map((step) => [step.id, step]));
	// Compare the order of shared IDs only. Additions/removals alone are not moves.
	const retained = spec.steps.filter((step) => prior.has(step.id)).map((step) => step.id);
	const oldOrder = [...prior.keys()].filter((id) => retained.includes(id));
	const children = new Map<string, string[]>();
	for (const step of spec.steps) {
		for (const parent of step.dependsOn ?? []) {
			if (!children.has(parent)) children.set(parent, []);
			children.get(parent)!.push(step.id);
		}
	}
	return spec.steps.map((step) => {
		const previous = prior.get(step.id);
		const revised = !!previous && changed(step, previous);
		const moved = !!previous && retained.indexOf(step.id) !== oldOrder.indexOf(step.id);
		const status = !spec.previous ? "" : !previous ? "Added" : revised ? "Changed" : moved ? "Moved" : "Unchanged";
		const include = included(fields, step);
		const note = fields[`plan.note.${step.id}`] ?? "";
		const description = fields[`plan.edit.${step.id}`] ?? step.detail ?? "";
		const edited = description.trim() !== (step.detail ?? "").trim();
		// Traverse through excluded intermediates too. The last included step still needs the root.
		const affected = new Set<string>();
		if (!include || revised || edited) {
			for (const child of children.get(step.id) ?? []) affected.add(child);
			for (const id of affected) for (const child of children.get(id) ?? []) affected.add(child);
		}
		const impacted = spec.steps.filter((item) => affected.has(item.id) && included(fields, item));
		const targets = impacted.map((item) => `${item.title} (${item.id})`).join(", ");
		const checked = fields[`plan.checked.${step.id}`] === "yes";
		let conflict: string | undefined;
		if (!include && fields[`plan.include.${step.id}`] !== "no")
			conflict = `Check the inclusion choice for ${step.id}.`;
		else if (targets && !include) conflict = `Restore ${step.title} or exclude its dependent steps: ${targets}.`;
		else if (targets && !checked) conflict = `Check whether changes to ${step.title} still work for ${targets}.`;
		return {
			step,
			previous,
			status,
			moved,
			include,
			note,
			description,
			edited,
			affected,
			targets,
			checked,
			conflict,
		};
	});
}

export function planReply(spec: Plan, fields: Fields): Reply {
	const rows = planRows(spec, fields);
	const lines = [`Plan review: ${spec.title} (proposal only)`];
	for (const { step, include, note, description, edited, targets, checked } of rows) {
		lines.push(`${include ? "Include" : "Exclude"} ${step.id}: ${step.title}`);
		if (include && edited)
			lines.push(description.trim() ? `  Suggested description: ${description.trim()}` : "  Remove description");
		if (include && targets && checked) lines.push(`  Checked dependencies: ${targets}`);
		if (note.trim()) lines.push(`  Note: ${note.trim()}`);
	}
	for (const comment of spec.unresolved ?? []) lines.push(`Still open: ${comment}`);
	const overall = fields["plan.note"]?.trim();
	if (overall) lines.push(`Overall: ${overall}`);
	const error = rows.find((row) => row.conflict)?.conflict;
	return { text: lines.map(indentLines).join("\n"), error };
}

export const evidence = {
	direct: "Direct support",
	inference: "Inference",
	conflicting: "Conflicting evidence",
	unknown: "Unknown",
};

export function secureLink(value: string): boolean {
	if (!/^https:\/\/[^/]/i.test(value) || /[\s\p{Cc}\\]/u.test(value)) return false;
	try {
		const url = new URL(value);
		return url.protocol === "https:" && !!url.hostname && !url.username && !url.password;
	} catch {
		return false;
	}
}

export function validateResearch(spec: Research): string | undefined {
	if (!distinctIds(spec.findings)) return "Use distinct, single-line finding IDs.";
	for (const { id, basis, sources, claim, explanation } of spec.findings) {
		if (!claim.trim()) return `Provide a claim for ${id}.`;
		if (!Object.hasOwn(evidence, basis) || !explanation.trim()) return `Explain the evidence basis for ${id}.`;
		if (basis === "direct" && !sources.length) return `Provide direct support for ${id}.`;
		const citations = new Set<string>();
		for (const { title, date, url } of sources) {
			if (!title.trim()) return `Provide a source title for ${id}.`;
			if (url !== undefined && !secureLink(url)) return `Use an HTTPS source URL without credentials for ${id}.`;
			citations.add(JSON.stringify([title.trim(), date?.trim(), url]));
		}
		if (basis === "conflicting" && citations.size < 2) return `Provide both conflicting sources for ${id}.`;
	}
}

export const requests = [
	["challenge", "Challenge", "I challenge this claim. Please check for counterevidence."],
	["verify", "Verify", "Please verify this claim."],
	["investigate", "Investigate further", "Please investigate further."],
] as const;

export function researchReply(spec: Research, fields: Fields): Reply {
	const lines = [`Research follow-up: ${spec.title}`];
	const compare = spec.findings.filter(({ id }) => fields[`research.compare.${id}`] === "yes").map((item) => item.id);
	if (compare.length === 1)
		return { text: indentLines(lines[0]), error: "Select at least two findings to compare or clear the comparison." };
	if (compare.length) lines.push(`Compare these findings: ${compare.join(", ")}.`);
	for (const { id, claim, basis, explanation, sources } of spec.findings) {
		const actions = requests.filter(([key]) => fields[`research.${key}.${id}`] === "yes");
		const question = fields[`research.question.${id}`]?.trim();
		if (!actions.length && !question && !compare.includes(id)) continue;
		lines.push("", `${id}: ${claim}`, `${evidence[basis]}: ${explanation}`);
		for (const source of sources) {
			lines.push(`  • ${[source.title, source.date, source.note, source.url].filter(Boolean).join(" · ")}`);
		}
		for (const [, , request] of actions) lines.push(request);
		if (question) lines.push(`Question: ${question}`);
	}
	const error = lines.length === 1 ? "Choose a follow-up or ask a question about a finding." : undefined;
	return { text: lines.map(indentLines).join("\n"), error };
}
