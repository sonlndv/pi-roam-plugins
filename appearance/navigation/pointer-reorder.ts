import { bindLinkDrag } from "./link-drag.ts";
import { blocking, HOLD, LINK, rests, SHAKE, slide, type Slide } from "./row-slide.ts";

type ReorderRow = { readonly line: HTMLElement; readonly key: string; readonly group: string };

/** A grip uses Pointer Events, and a plain click stays a click. In the phone's sidebar a finger rests first, and the whole row is a grip. A mouse also drags the row's link (link-drag.ts). */
export function mountPointerReorder<T extends ReorderRow>(
	rail: HTMLElement,
	gripSelector: string,
	rowOf: (element: Element) => T | undefined,
	move: (from: T, to: T, after: boolean) => void,
) {
	const doc = rail.ownerDocument;
	let drag: { readonly id: number; readonly x: number; readonly y: number; readonly grip: HTMLElement; readonly from: T; active: boolean; moved?: boolean; readonly hold?: number } | undefined;
	let carried: Slide | undefined;
	let suppressClick = false;
	const finish = (change?: () => void) => {
		const held = drag;
		drag = undefined;
		carried?.end(change);
		carried = undefined;
		if (!held) return;
		clearTimeout(held.hold);
		window.removeEventListener("touchmove", touchMove, blocking);
		held.grip.removeAttribute("data-son-grabbed");
		if (held.grip.hasPointerCapture(held.id)) held.grip.releasePointerCapture(held.id);
	};
	// From the moment the row is picked up, neither the list nor the sidebar follows the finger. The sidebar's
	// swipe listens on the document, so this has to hear the finger before it: on the window.
	const touchMove = (event: TouchEvent) => {
		if (!drag?.active) return;
		if (event.cancelable) event.preventDefault();
		event.stopPropagation();
	};
	const lift = () => {
		if (!drag) return;
		drag.active = true;
		drag.grip.setPointerCapture(drag.id);
		pick();
	};
	/** The row itself in the hand, and the others make room (row-slide.ts). */
	const pick = () => { const item = drag?.from.line.parentElement; if (drag && item) carried = slide([item], drag.y); };
	const aim = (from: T, y: number) => {
		const item = from.line.parentElement;
		if (!carried || !item?.parentElement) return;
		carried.follow(y);
		const others = [...item.parentElement.children].flatMap((node) => {
			const row = node !== item && node instanceof HTMLElement && node.offsetHeight > 0 && node.firstElementChild ? rowOf(node.firstElementChild) : undefined;
			return row?.group === from.group ? [row] : [];
		});
		const parts = others.map((row) => [row.line.parentElement!]);
		const { now, first } = carried.slot(parts);
		if (now === first) { carried.open(); return; }
		carried.open(parts, now);
		return now < first ? { row: others[now], after: false } : { row: others[now - 1], after: true };
	};
	const down = (event: PointerEvent) => {
		if (!event.isPrimary || event.button !== 0) return;
		suppressClick = false;
		if (drag || !(event.target instanceof Element)) return;
		const rest = rests(rail, event);
		const grip = event.target.closest<HTMLElement>(rest ? `${LINK}, ${gripSelector}` : gripSelector);
		const from = grip ? rowOf(grip) : undefined;
		if (!grip || !from) return;
		if (event.pointerType === "touch") window.addEventListener("touchmove", touchMove, blocking);
		const hold = rest ? window.setTimeout(lift, HOLD) : undefined;
		drag = { id: event.pointerId, x: event.clientX, y: event.clientY, grip, from, active: false, hold };
		if (!rest) grip.setPointerCapture(event.pointerId);
	};
	const motion = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		const far = Math.hypot(event.clientX - drag.x, event.clientY - drag.y);
		if (!drag.active && drag.hold !== undefined) {
			if (far > SHAKE) finish();
			return;
		}
		if (far > SHAKE) drag.moved = true;
		if (!drag.active) {
			if (far < 6) return;
			drag.active = true;
			drag.grip.setAttribute("data-son-grabbed", "");
			pick();
		}
		aim(drag.from, event.clientY);
	};
	const drop = (from: T, y: number) => {
		const next = aim(from, y);
		finish(next && (() => move(from, next.row, next.after)));
	};
	let linked: T | undefined;
	const lifted = (grab: number, y: number) => {
		const item = linked?.line.parentElement;
		if (item?.isConnected) carried ??= slide([item], y, grab);
		return linked;
	};
	const stopLink = bindLinkDrag(rail, {
		pick: (link) => { linked = rowOf(link); return linked?.line.parentElement ?? undefined; },
		over: (_, y, grab) => { const from = lifted(grab, y); if (from) aim(from, y); },
		out: () => { carried?.end(); carried = undefined; },
		drop: (_, y, grab) => { const from = lifted(grab, y); if (from) drop(from, y); },
		end: () => finish(),
	});
	const up = (event: PointerEvent) => {
		if (!drag || event.pointerId !== drag.id) return;
		const from = drag.from;
		// A slow press of a button that moved nothing is still a press. A link would leave the sidebar.
		suppressClick = drag.active && (drag.hold === undefined || !!drag.moved || drag.grip.matches(LINK));
		drop(from, event.clientY);
	};
	const cancel = (event: PointerEvent) => { if (event.pointerId === drag?.id) finish(); };
	const click = (event: MouseEvent) => {
		if (!suppressClick || event.detail === 0) return;
		suppressClick = false;
		event.preventDefault();
		event.stopPropagation();
	};
	// The phone's own menu and drag of a held link would end the touch.
	const own = (event: Event) => { if (drag?.hold !== undefined) event.preventDefault(); };
	const abort = (event: KeyboardEvent) => { if (event.key === "Escape" && drag) { suppressClick = true; finish(); } };
	const listeners = { pointerdown: down, pointermove: motion, pointerup: up, pointercancel: cancel, lostpointercapture: cancel, click, keydown: abort, contextmenu: own, dragstart: own };
	for (const [type, listener] of Object.entries(listeners)) rail.addEventListener(type, listener as EventListener, true);
	const blur = () => finish();
	doc.defaultView?.addEventListener("blur", blur);
	return () => {
		finish();
		stopLink();
		for (const [type, listener] of Object.entries(listeners)) rail.removeEventListener(type, listener as EventListener, true);
		doc.defaultView?.removeEventListener("blur", blur);
	};
}
