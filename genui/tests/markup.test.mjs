import { expect, test } from "vitest";
import { fit, layout, locate, navigate, resizeMark, translateMark } from "../markup.ts";

const image = { width: 1200, height: 750 };
const phone = { width: 360, height: 600 };
const center = { x: 180, y: 300 };
const button = { x: 270, y: 280 };

test("letterboxing and zoom keep the annotation on the mockup, not the screen", () => {
	expect(layout(image, phone, fit)).toEqual({ left: 0, top: 187.5, width: 360, height: 225 });
	const zoom = navigate(image, phone, fit, button, button, 4);
	const target = locate(image, phone, zoom, button);
	expect(target.x).toBeCloseTo(900);
	expect(target.y).toBeCloseTo((280 - 187.5) / .3);
	const moved = navigate(image, phone, zoom, button, center, 1);
	expect(locate(image, phone, moved, center).x).toBeCloseTo(target.x);
	expect(locate(image, phone, moved, center).y).toBeCloseTo(target.y);
	expect(navigate(image, phone, moved, center, button, .01)).toEqual(fit);
});

test("pan, pinch and drawing beyond the edge stay bounded", () => {
	const zoom = navigate(image, phone, fit, center, { x: 1e5, y: -1e5 }, 50);
	expect(zoom.zoom).toBe(8);
	const r = layout(image, phone, zoom);
	expect(r.left).toBe(0);
	expect(r.top + r.height).toBe(phone.height);
	expect(locate(image, phone, fit, { x: -10, y: 590 })).toEqual({ x: 0, y: 750 });
});

test("moving a caption preserves its anchor and the undo snapshot", () => {
	const note = { kind: "note", text: "Greener", at: {x:250,y:300}, target: {x:75,y:150}, color: "#ffc354", scale: 1 };
	const moved = translateMark(note, {x:150, y:-60}, image);
	expect(moved.at).toEqual({x:400,y:240});
	expect(moved.target).toEqual({x:75,y:150});
	expect(note.at).toEqual({x:250,y:300});
});

test("moving a box into the image edge keeps its original dimensions", () => {
	const mark = {kind:"box",from:{x:300,y:200},to:{x:500,y:500},scale:1,color:"#ffffff"};
	const moved = translateMark(mark, {x:-600,y:400}, image);
	expect(moved.from).toEqual({x:0,y:450});
	expect(moved.to).toEqual({x:200,y:750});
});

test("resizing near an edge keeps the arrow tip anchored and within the image", () => {
	const arrow = { kind: "arrow", from: {x:10,y:10}, to: {x:300,y:100}, scale:1, color:"#ffc354" };
	const larger = resizeMark(arrow, 1.5, image);
	expect(larger.to).toEqual(arrow.to);
	expect(larger.from.x).toBeCloseTo(0);
	expect(larger.from.y).toBeGreaterThan(0);
});
