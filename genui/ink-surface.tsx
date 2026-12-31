import { useLayoutEffect, useRef } from "react";
import { hitTest, layout, locate, navigate, paint, translateMark, type Mark, type Point, type Tool, type View } from "./markup.ts";

type Props = {
	source: HTMLCanvasElement;
	label: string;
	tool: Tool;
	color: string;
	marks: readonly Mark[];
	add(mark: Mark): void;
	replace(index: number, mark: Mark): void;
	edit(index: number | null, mark: Mark, screen: Point): void;
	disabled: boolean;
	view: View;
	onView: (view: View) => void;
};

type Contact = { at: Point; touch: boolean };
type Gesture =
	| { kind: "ink"; id: number; mark: Extract<Mark, {kind: "pen" | "box" | "arrow"}> }
	| { kind: "place"; id: number; start: Point; mark: Mark }
	| { kind: "move"; id: number; start: Point; index: number; preview?: Mark }
	| { kind: "pan"; id: number }
	| { kind: "pinch"; first: number; second: number; center: Point; distance: number };

const pinch = (a: Point, b: Point) => ({
	center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
	distance: Math.hypot(a.x - b.x, a.y - b.y),
});

export function InkSurface(props: Props) {
	const { source, label } = props;
	const stage = useRef<HTMLDivElement>(null);
	const image = useRef<HTMLDivElement>(null);
	const host = useRef<HTMLDivElement>(null);
	const ink = useRef<HTMLCanvasElement>(null);
	const latest = useRef(props);
	const sync = useRef<((previous: Props) => void) | null>(null);

	useLayoutEffect(() => {
		const previous = latest.current;
		latest.current = props;
		sync.current?.(previous);
	});

	useLayoutEffect(() => {
		if (!stage.current || !image.current || !host.current || !ink.current) return;
		const node = stage.current, layer = image.current, mount = host.current, canvas = ink.current;
		const size = { width: source.width, height: source.height };
		let bounds = node.getBoundingClientRect();
		let view = latest.current.view;
		const contacts = new Map<number, Contact>();
		let gesture: Gesture | null = null;
		let frame: number | undefined;
		const ctx = canvas.getContext("2d");

		function repaint() {
			if (!ctx || frame !== undefined) return;
			frame = requestAnimationFrame(() => {
				frame = undefined;
				ctx.clearRect(0, 0, size.width, size.height);
				const active = gesture;
				const marks = latest.current.marks;
				paint(ctx, size, active?.kind === "move" && active.preview
					? marks.with(active.index, active.preview) : marks);
				if (active?.kind === "ink") paint(ctx, size, [active.mark]);
			});
		}

		function place() {
			const { left, top, width } = layout(size, bounds, view);
			layer.style.transform = `translate(${left}px, ${top}px) scale(${size.width ? width / size.width : 0})`;
		}

		function clear() {
			gesture = null;
			for (const id of contacts.keys()) {
				contacts.delete(id);
				if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
			}
			repaint();
		}

		function changeView(from: Point, to: Point, factor = 1) {
			const next = navigate(size, bounds, view, from, to, factor);
			if (next.zoom === view.zoom && next.x === view.x && next.y === view.y) return;
			view = next;
			place();
			latest.current.onView(next);
		}

		function local(event: MouseEvent, rect = node.getBoundingClientRect()): Point {
			return { x: event.clientX - rect.left, y: event.clientY - rect.top };
		}

		function inside(at: Point) {
			const { left, top, width, height } = layout(size, bounds, view);
			return width > 0 && height > 0 && at.x >= left && at.x <= left + width && at.y >= top && at.y <= top + height;
		}

		function down(event: PointerEvent) {
			const { disabled, tool, color, marks } = latest.current;
			const id = event.pointerId, touch = event.pointerType === "touch";
			const first = contacts.entries().next().value;
			if (disabled || event.button !== 0 || contacts.has(id)) return;
			if (first ? !touch || !first[1].touch : touch && !event.isPrimary) return;
			const at = local(event), within = inside(at);
			if (!touch && !within) return;
			if (touch) event.preventDefault();
			try { node.setPointerCapture(id); } catch { return; }
			contacts.set(id, { at, touch });
			if (first && contacts.size === 2) {
				gesture = { kind: "pinch", first: first[0], second: id, ...pinch(first[1].at, at) };
				repaint();
				return;
			}
			if (first || !within) return;
			const point = locate(size, bounds, view, at);
			const unit = size.width / layout(size, bounds, view).width;
			if (ctx && (tool === "pan" || tool === "note" || tool === "text")) {
				const index = hitTest(ctx, size, marks, point, (touch ? 9 : 4) * unit);
				if (index >= 0 && (tool === "pan" || "text" in marks[index])) {
					gesture = {kind: "move", id, start: at, index};
					return;
				}
			}
			if (tool === "pan") {
				gesture = { kind: "pan", id };
				return;
			}
			const style = { color, scale: 1 };
			if (tool === "text" || tool === "note") {
				const span = Math.min(size.width, size.height);
				style.scale = Math.min(1.75, Math.max(1, 12 * unit / (span * .03)));
				const offset = Math.min(size.height * .32, Math.max(size.height * .16, unit * 60));
				const y = point.y + (point.y < size.height / 2 ? offset : -offset);
				const mark: Mark = tool === "note"
					? {kind: tool, at: {x: point.x, y}, target: point, text: "", ...style}
					: {kind: tool, at: point, text: "", ...style};
				gesture = { kind: "place", id, start: at, mark };
				return;
			}
			gesture = { kind: "ink", id, mark: tool === "pen"
				? {kind: tool, points: [point], ...style}
				: {kind: tool, from: point, to: point, ...style} };
			repaint();
		}

		function extend(edit: Extract<Gesture, { kind: "ink" }>, at: Point) {
			const { mark } = edit;
			const point = locate(size, bounds, view, at);
			if (mark.kind === "pen") {
				const last = mark.points.at(-1);
				if (!last || last.x !== point.x || last.y !== point.y) mark.points.push(point);
			} else mark.to = point;
		}

		function move(event: PointerEvent) {
			const id = event.pointerId, contact = contacts.get(id);
			if (!contact) return;
			const rect = node.getBoundingClientRect(), at = local(event, rect), previous = contact.at;
			contact.at = at;
			const active = gesture;
			if (!active) return;
			if (active.kind === "pinch") {
				if (id !== active.first && id !== active.second) return;
				const a = contacts.get(active.first), b = contacts.get(active.second);
				if (!a || !b) return;
				const next = pinch(a.at, b.at);
				gesture = { ...active, ...next };
				changeView(active.center, next.center, active.distance > 0 ? next.distance / active.distance : 1);
			} else if (active.id === id) {
				if (active.kind === "pan") changeView(previous, at);
				else if (active.kind === "move" || active.kind === "place") {
					const dx = at.x - active.start.x, dy = at.y - active.start.y;
					if ((active.kind === "place" || !active.preview) && Math.hypot(dx, dy) < 5) return;
					if (active.kind === "place") {
						gesture = {kind: "pan", id};
						changeView(active.start, at);
					} else {
						const unit = size.width / layout(size, bounds, view).width;
						active.preview = translateMark(latest.current.marks[active.index], {x: dx*unit, y: dy*unit}, size);
						repaint();
					}
				} else {
					if (active.mark.kind === "pen") {
						for (const sample of event.getCoalescedEvents?.() ?? []) extend(active, local(sample, rect));
					}
					extend(active, at);
					repaint();
				}
			}
		}

		function end(event: PointerEvent) {
			const id = event.pointerId;
			if (!contacts.delete(id) || !gesture) return;
			if (gesture.kind === "pinch" ? id === gesture.first || id === gesture.second : id === gesture.id) {
				gesture = null;
				repaint();
			}
		}

		function up(event: PointerEvent) {
			const active = gesture;
			end(event);
			if (!active || active.kind === "pinch" || active.id !== event.pointerId) return;
			const props = latest.current;
			const screen = {x: event.clientX, y: event.clientY};
			if (active.kind === "move") {
				if (active.preview) props.replace(active.index, active.preview);
				else props.edit(active.index, props.marks[active.index], screen);
			} else if (active.kind === "place" && inside(local(event))) {
				props.edit(null, active.mark, screen);
			} else if (active.kind === "ink") {
				extend(active, local(event));
				const { mark } = active;
				if (mark.kind === "pen" || mark.from.x !== mark.to.x || mark.from.y !== mark.to.y) props.add(mark);
			}
		}

		function wheel(event: WheelEvent) {
			event.preventDefault();
			if (latest.current.disabled) return;
			const at = local(event);
			if (!inside(at)) return;
			const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
			if (gesture) clear();
			changeView(at, at, Math.exp(-delta * 0.002));
		}

		sync.current = previous => {
			const next = latest.current;
			if (previous.disabled !== next.disabled || previous.tool !== next.tool || previous.marks !== next.marks) clear();
			measure();
			if (previous.view !== next.view && view !== next.view) {
				if (gesture) clear();
				view = next.view;
				place();
			}
			if (previous.marks !== next.marks) repaint();
		};
		function measure() {
			const next = node!.getBoundingClientRect();
			if (bounds.width === next.width && bounds.height === next.height) return;
			bounds = next;
			clear();
			place();
		}
		const observer = new ResizeObserver(measure);
		mount.append(source);
		place();
		repaint();
		observer.observe(node);
		node.addEventListener("pointerdown", down);
		node.addEventListener("pointermove", move);
		node.addEventListener("pointerup", up);
		node.addEventListener("pointercancel", end);
		node.addEventListener("lostpointercapture", end);
		node.addEventListener("wheel", wheel, { passive: false });
		return () => {
			observer.disconnect();
			sync.current = null;
			node.removeEventListener("pointerdown", down);
			node.removeEventListener("pointermove", move);
			node.removeEventListener("pointerup", up);
			node.removeEventListener("pointercancel", end);
			node.removeEventListener("lostpointercapture", end);
			node.removeEventListener("wheel", wheel);
			clear();
			if (frame !== undefined) cancelAnimationFrame(frame);
			if (source.parentNode === mount) mount.removeChild(source);
		};
	}, [source]);

	return <div ref={stage} data-ink-stage="" style={{ cursor: props.tool === "pan" ? "grab" : "crosshair", flex: 1, minHeight: 0, width: "100%", position: "relative", overflow: "hidden", touchAction: "none", userSelect: "none" }}>
		<div ref={image} role="img" aria-label={label} style={{
			position: "absolute", top: 0, left: 0, width: source.width, height: source.height,
			transformOrigin: "top left", pointerEvents: "none",
		}}>
			<div ref={host} style={{ position: "absolute", inset: 0, lineHeight: 0 }} />
			<canvas ref={ink} data-ink="" aria-hidden="true" width={source.width} height={source.height}
				style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
		</div>
	</div>;
}
