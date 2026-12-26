export type ReorderRow = { readonly line: HTMLElement; readonly key: string; readonly group: string };

/** A grip uses Pointer Events, not HTML drag data. A plain click stays a click. */
export function mountPointerReorder<T extends ReorderRow>(
	rail: HTMLElement,
	gripSelector: string,
	rowOf: (element: Element) => T | undefined,
	move: (from: T, to: T, after: boolean) => void,
) {
	const doc = rail.ownerDocument;
	let drag: { readonly id: number; readonly x: number; readonly y: number; readonly grip: HTMLElement; readonly from: T; active: boolean } | undefined;
	let marker: HTMLElement | undefined;
	let suppressClick = false;
	const clear = () => { marker?.removeAttribute("data-son-pointer-drop"); marker = undefined; };
	const finish = () => {
		const held = drag;
		drag = undefined;
		clear();
		if (!held) return;
		held.grip.removeAttribute("data-son-grabbed");
		if (held.grip.hasPointerCapture(held.id)) held.grip.releasePointerCapture(held.id);
	};
	const down = (event: PointerEvent) => {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick = false;
		if (drag || !(event.target instanceof Element)) return;
		const grip = event.target.closest<HTMLElement>(gripSelector);
		const from = grip ? rowOf(grip) : undefined;
		if (!grip || !from) return;
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY, grip, from, active: false };
		grip.setPointerCapture(event.pointerId);
	};
	const target = (event: PointerEvent) => {
		const point = doc.elementFromPoint(event.clientX, event.clientY);
		const row = point && rail.contains(point) ? rowOf(point) : undefined;
		if (!row || !drag || row.key === drag.from.key || row.group !== drag.from.group) return;
		const bounds = row.line.getBoundingClientRect();
		return { row, after: event.clientY >= bounds.top + bounds.height / 2 };
	};
	const motion = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		if (!drag.active) {
			if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
			drag.active = true;
			drag.grip.setAttribute("data-son-grabbed", "");
		}
		const next = target(event);
		if (marker !== next?.row.line) { clear(); marker = next?.row.line; }
		marker?.setAttribute("data-son-pointer-drop", next?.after ? "after" : "before");
	};
	const up = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		const from = drag.from;
		const next = drag.active ? target(event) : undefined;
		suppressClick = drag.active;
		finish();
		if (next) move(from, next.row, next.after);
	};
	const cancel = (event: PointerEvent) => { if (event.pointerId === drag?.id) finish(); };
	const click = (event: MouseEvent) => {
		if (!suppressClick || event.detail === 0) return;
		suppressClick = false;
		event.preventDefault();
		event.stopPropagation();
	};
	const abort = (event: KeyboardEvent) => { if (event.key === "Escape" && drag) { suppressClick = true; finish(); } };
	const listeners = { pointerdown: down, pointermove: motion, pointerup: up, pointercancel: cancel, lostpointercapture: cancel, click, keydown: abort };
	for (const [type, listener] of Object.entries(listeners)) rail.addEventListener(type, listener as EventListener, true);
	doc.defaultView?.addEventListener("blur", finish);
	return () => {
		finish();
		for (const [type, listener] of Object.entries(listeners)) rail.removeEventListener(type, listener as EventListener, true);
		doc.defaultView?.removeEventListener("blur", finish);
	};
}
