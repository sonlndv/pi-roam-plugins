/** Browser-local order. Only currently visible sibling IDs may be moved. */
export function orderedProjects<T extends { readonly id: string }>(native: readonly T[], saved: readonly string[]): readonly T[] {
	const remaining = new Map(native.map((project) => [project.id, project]));
	const ordered: T[] = [];
	for (const id of saved) {
		const project = remaining.get(id);
		if (project === undefined) continue;
		ordered.push(project);
		remaining.delete(id);
	}
	return [...ordered, ...remaining.values()];
}

function moveProject(ids: readonly string[], from: string, to: string, after: boolean): readonly string[] {
	if (from === to || !ids.includes(from) || !ids.includes(to)) return ids;
	const next = ids.filter((id) => id !== from);
	next.splice(next.indexOf(to) + Number(after), 0, from);
	return next.every((id, i) => id === ids[i]) ? ids : next;
}

/** Room for the places of projects that are away: archived, moved or no longer readable. */
const AWAY = 256;

/** Move within the projects shown now. One that is away keeps its slot in the saved list for its return. */
export function moveSavedProject(
	native: readonly { readonly id: string }[],
	saved: readonly string[],
	from: string,
	to: string,
	after: boolean,
): readonly string[] {
	const ids = orderedProjects(native, saved).map(({ id }) => id);
	const moved = moveProject(ids, from, to, after);
	if (moved === ids) return saved;
	const shown = new Set(ids);
	const next = moved.values();
	let away = 0;
	const kept = saved.flatMap((id) => {
		if (shown.has(id)) return [next.next().value ?? id];
		return ++away > AWAY ? [] : [id];
	});
	return [...kept, ...next];
}

export function parseProjectOrder(value: unknown): readonly string[] | undefined {
	if (!Array.isArray(value) || value.some((id) => typeof id !== "string" || id.length === 0 || id.length > 200)) return;
	return [...new Set(value as string[])];
}

export function setProjectPinned(pins: readonly string[], id: string, pin: boolean): readonly string[] {
	if (pins.includes(id) === pin) return pins;
	return pin ? [...pins, id] : pins.filter((key) => key !== id);
}
