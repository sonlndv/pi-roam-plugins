export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Tool = "pan" | "box" | "pen" | "arrow" | "note" | "text";
export type Mark = (
	| { kind: "pen"; points: Point[] }
	| { kind: "box" | "arrow"; from: Point; to: Point }
	| { kind: "text"; at: Point; text: string }
	| { kind: "note"; at: Point; target: Point; text: string }
) & { color: string; scale: number };
export type View = { zoom: number; x: number; y: number };

export const fit: View = { zoom: 1, x: 0, y: 0 };
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const offset = (n: number, image: number, stage: number) => {
	const limit = Math.max(0, (image - stage) / 2);
	return limit === 0 ? 0 : clamp(n, -limit, limit);
};

export function layout(size: Size, stage: Size, view: View): { left: number; top: number; width: number; height: number } {
	const contain = size.width > 0 && size.height > 0
		? Math.min(stage.width / size.width, stage.height / size.height) : 0;
	const scale = contain * clamp(view.zoom, 1, 8);
	const width = size.width * scale, height = size.height * scale;
	return {
		left: (stage.width - width) / 2 + offset(view.x, width, stage.width),
		top: (stage.height - height) / 2 + offset(view.y, height, stage.height),
		width, height,
	};
}

export function navigate(size: Size, stage: Size, view: View, from: Point, to: Point, factor: number): View {
	const before = layout(size, stage, view);
	if (!before.width || !before.height) return { ...fit };
	const previous = clamp(view.zoom, 1, 8);
	const zoom = clamp(previous * (factor > 0 ? factor : 1), 1, 8);
	const ratio = zoom / previous;
	const width = before.width * ratio, height = before.height * ratio;
	return {
		zoom,
		x: offset(to.x - (from.x - before.left) * ratio - (stage.width - width) / 2, width, stage.width),
		y: offset(to.y - (from.y - before.top) * ratio - (stage.height - height) / 2, height, stage.height),
	};
}

export function locate(size: Size, stage: Size, view: View, point: Point): Point {
	const { left, top, width, height } = layout(size, stage, view);
	if (!width || !height) return { x: 0, y: 0 };
	return {
		x: clamp((point.x - left) / width, 0, 1) * size.width,
		y: clamp((point.y - top) / height, 0, 1) * size.height,
	};
}

type Label = Extract<Mark, { kind: "text" | "note" }>;
type Shape = Exclude<Mark, Label>;

const outline = "#171819";
const isLabel = (mark: Mark): mark is Label => mark.kind === "note" || mark.kind === "text";
const span = (size: Size) => Math.min(size.width, size.height);

function weights(size: Size, mark: Mark) {
	const base = clamp(span(size) * 0.006, 2, 16);
	return { stroke: base * mark.scale, halo: Math.max(1, base / 4) * mark.scale };
}

function traces(mark: Shape, stroke: number): Point[][] {
	if (mark.kind === "pen") return [mark.points];
	const { from, to } = mark;
	if (mark.kind === "box") return [[from, { x: to.x, y: from.y }, to, { x: from.x, y: to.y }, from]];
	const dx = to.x - from.x, dy = to.y - from.y;
	const head = Math.min(4 * stroke, Math.hypot(dx, dy) / 2);
	if (!head) return [[from]];
	const angle = Math.atan2(dy, dx);
	const wing = (a: number): Point => ({ x: to.x - head * Math.cos(a), y: to.y - head * Math.sin(a) });
	return [[from, to], [wing(angle - Math.PI / 6), to, wing(angle + Math.PI / 6)]];
}

function distance(point: Point, from: Point, to: Point): number {
	const dx = to.x - from.x, dy = to.y - from.y, squared = dx * dx + dy * dy;
	const x = point.x - from.x, y = point.y - from.y;
	const t = squared ? clamp((x * dx + y * dy) / squared, 0, 1) : 0;
	return Math.hypot(x - t * dx, y - t * dy);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
	const lines: string[] = [];
	let line = "";
	for (const word of text.split(/\s+/)) {
		const next = line ? `${line} ${word}` : word;
		if (ctx.measureText(next).width <= width) {
			line = next;
			continue;
		}
		if (line) lines.push(line);
		line = "";
		if (ctx.measureText(word).width <= width) {
			line = word;
			continue;
		}
		for (const char of word) {
			if (line && ctx.measureText(line + char).width > width) {
				lines.push(line);
				line = "";
			}
			line += char;
		}
	}
	if (line) lines.push(line);
	return lines;
}

function labelLayout(ctx: CanvasRenderingContext2D, size: Size, mark: Label) {
	const text = mark.text.trim();
	if (!text) return;
	const font = clamp(span(size) * 0.03, 14, 72) * mark.scale;
	ctx.font = `600 ${font}px Arial, sans-serif`;
	const lines = wrap(ctx, text, clamp(size.width * 0.46 - font * 1.4, font * 3, font * 17));
	const width = lines.reduce((max, line) => Math.max(max, ctx.measureText(line).width), 0) + font * 1.4;
	const step = font * 1.22, height = lines.length * step + font * 0.76;
	const radius = font * 0.38, border = font * 0.1;
	const outerWidth = width + 2 * border, outerHeight = height + 2 * border;
	const factor = Math.min(1, size.width / outerWidth, size.height / outerHeight);
	const insetX = outerWidth * factor / 2, insetY = outerHeight * factor / 2;
	const x = clamp(mark.at.x, insetX, size.width - insetX);
	const y = clamp(mark.at.y, insetY, size.height - insetY);
	return { lines, width, height, step, radius, border, factor, x, y };
}

function outlined(ctx: CanvasRenderingContext2D, path: Path2D, color: string, stroke: number, halo: number): void {
	ctx.strokeStyle = outline;
	ctx.lineWidth = stroke + 2 * halo;
	ctx.stroke(path);
	ctx.strokeStyle = color;
	ctx.lineWidth = stroke;
	ctx.stroke(path);
}

function dot(ctx: CanvasRenderingContext2D, point: Point, color: string, radius: number, halo: number): void {
	const path = new Path2D();
	path.arc(point.x, point.y, radius, 0, Math.PI * 2);
	ctx.strokeStyle = outline;
	ctx.lineWidth = 2 * halo;
	ctx.stroke(path);
	ctx.fillStyle = color;
	ctx.fill(path);
}

export function paint(ctx: CanvasRenderingContext2D, size: Size, marks: readonly Mark[]): void {
	if (span(size) <= 0) return;
	ctx.save();
	try {
		ctx.lineCap = ctx.lineJoin = "round";
		ctx.setLineDash([]);
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		for (const mark of marks) {
			const { stroke, halo } = weights(size, mark);
			const path = new Path2D();
			if (isLabel(mark)) {
				const label = labelLayout(ctx, size, mark);
				if (!label) continue;
				const { x, y, width, height, radius, border, factor, step, lines } = label;
				if (mark.kind === "note") {
					path.moveTo(x, y);
					path.lineTo(mark.target.x, mark.target.y);
					outlined(ctx, path, mark.color, stroke * 0.55, halo * 0.75);
					dot(ctx, mark.target, mark.color, stroke * 1.3, halo);
				}
				const card = new Path2D();
				card.roundRect(-width / 2, -height / 2, width, height, radius);
				ctx.save();
				try {
					ctx.translate(x, y);
					ctx.scale(factor, factor);
					ctx.fillStyle = "#1c1d20";
					ctx.fill(card);
					outlined(ctx, card, mark.color, border, border / 2);
					ctx.fillStyle = "#fff";
					lines.forEach((line, i) => ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * step));
				} finally { ctx.restore(); }
				continue;
			}

			const lines = traces(mark, stroke);
			const line = lines[0], first = line?.[0];
			if (!line || !first) continue;
			if (lines.length === 1 && line.every(p => p.x === first.x && p.y === first.y)) {
				dot(ctx, first, mark.color, stroke / 2, halo);
				continue;
			}
			for (const points of lines) {
				const start = points[0];
				if (!start) continue;
				path.moveTo(start.x, start.y);
				for (const p of points) path.lineTo(p.x, p.y);
			}
			outlined(ctx, path, mark.color, stroke, halo);
		}
	} finally { ctx.restore(); }
}

export function hitTest(ctx: CanvasRenderingContext2D, size: Size, marks: readonly Mark[], point: Point, tolerance: number): number {
	if (span(size) <= 0) return -1;
	ctx.save();
	try {
		for (let i = marks.length - 1; i >= 0; i--) {
			const mark = marks[i];
			if (!mark) continue;
			if (isLabel(mark)) {
				const label = labelLayout(ctx, size, mark);
				if (!label) continue;
				const { x, y, width, height, radius, factor, border } = label;
				const dx = Math.max(0, Math.abs(point.x - x) / factor - width / 2 + radius);
				const dy = Math.max(0, Math.abs(point.y - y) / factor - height / 2 + radius);
				if (Math.hypot(dx, dy) <= radius + border) return i;
			} else {
				const { stroke, halo } = weights(size, mark);
				const reach = stroke / 2 + halo + Math.max(0, tolerance);
				if (traces(mark, stroke).some(line =>
					line.some((p, j) => distance(point, line[j - 1] ?? p, p) <= reach))) return i;
			}
		}
		return -1;
	} finally { ctx.restore(); }
}

export function translateMark(mark: Mark, delta: Point, size: Size): Mark {
	if (isLabel(mark)) return {
		...mark,
		at: { x: clamp(mark.at.x + delta.x, 0, size.width), y: clamp(mark.at.y + delta.y, 0, size.height) },
	};
	const points = mark.kind === "pen" ? mark.points : [mark.from, mark.to];
	if (!points.length) return mark;
	let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
	for (const p of points) {
		left = Math.min(left, p.x);
		top = Math.min(top, p.y);
		right = Math.max(right, p.x);
		bottom = Math.max(bottom, p.y);
	}
	const dx = clamp(delta.x, Math.min(0, -left), Math.max(0, size.width - right));
	const dy = clamp(delta.y, Math.min(0, -top), Math.max(0, size.height - bottom));
	const move = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });
	return mark.kind === "pen"
		? { ...mark, points: mark.points.map(move) }
		: { ...mark, from: move(mark.from), to: move(mark.to) };
}

export function resizeMark(mark: Mark, scale: number, size: Size): Mark {
	if (!("from" in mark)) return { ...mark, scale };
	const arrow = mark.kind === "arrow";
	const fixed = arrow ? mark.to : mark.from;
	const moving = arrow ? mark.from : mark.to;
	const dx = moving.x - fixed.x, dy = moving.y - fixed.y;
	const limit = (value: number, delta: number, edge: number) =>
		delta ? ((delta > 0 ? edge : 0) - value) / delta : Infinity;
	const ratio = Math.min(scale / mark.scale, limit(fixed.x, dx, size.width), limit(fixed.y, dy, size.height));
	const point = { x: fixed.x + dx * ratio, y: fixed.y + dy * ratio };
	return { ...mark, scale: mark.scale * ratio, from: arrow ? point : fixed, to: arrow ? fixed : point };
}
