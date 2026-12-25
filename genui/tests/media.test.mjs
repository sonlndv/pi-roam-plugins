import { expect, test } from "vitest";
import { extension } from "./authored.mjs";
import { readMedia } from "../media.ts";

const input = { path: "/home/test/uploads/session/chart.png", kind: "image", label: "Revenue by quarter" };
const read = patch => readMedia(JSON.stringify({ ...input, ...patch }));

test("accepts real image and video paths with accessible labels", () => {
	expect(read({})).toEqual(input);
	expect(read({ kind: "video", path: "C:\\Pi\\uploads\\session\\clip.MP4", caption: "Silent clip" }).caption).toBe("Silent clip");
});

test.each([
	{ path: "https://example.invalid/track.png" }, { path: "file:///secret/pic.png" }, { path: "relative.png" },
	{ path: "/tmp/page.svg" }, { path: "/tmp/note.md" }, { path: "/tmp/song.mp3" },
	{ kind: "video" }, { label: "  " }, { caption: "x".repeat(501) },
])("rejects unsafe or unsupported descriptors: %o", patch => expect(() => read(patch)).toThrow());


test("media authoring returns a copyable fence and cannot break out of it", async () => {
	const tool = extension().tools.find(tool => tool.name === "son__genui__media");
	const args = { ...input, label: "An image with ``` in the label" };
	const result = await tool.execute(args);
	const match = /```genui-media\n([^\n]+)\n```$/.exec(result.structuredOutput);
	expect(match).not.toBeNull();
	expect(match[1]).not.toContain("`");
	expect(readMedia(match[1])).toEqual(args);
	await expect(tool.execute({ ...input, path: "https://example.invalid/a.png" })).rejects.toThrow();
});

const project = { projectRef: "01985996-6573-7382-8804-941ce960270c", kind: "image", label: "Project screenshot" };
test("project preview references use the same fence, without exposing a path or URL", () => {
	expect(readMedia(JSON.stringify(project))).toEqual(project);
});
test.each([
	{ projectRef: "https://example.invalid/picture.png" },
	{ projectRef: "../../other/invoice.png" },
	{ projectRef: "" },
	{ path: "/tmp/another.png" },
	{ url: "https://example.invalid/picture.png" },
	{ kind: "audio" },
])("rejects malformed or mixed project references: %o", patch => {
	expect(() => readMedia(JSON.stringify({ ...project, ...patch }))).toThrow();
});
