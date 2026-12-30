import { expect, test } from "vitest";
import { extension } from "./authored.mjs";
import { readMedia } from "../media.ts";

const input = { path: "/home/test/uploads/session/chart.png", kind: "image", label: "Revenue by quarter" };
const api = { env: { cwd: "/home/test/work" } };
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
	const result = await tool.execute(args, api);
	const match = /```genui-media\n([^\n]+)\n```$/.exec(result.structuredOutput);
	expect(match).not.toBeNull();
	expect(match[1]).not.toContain("`");
	expect(readMedia(match[1])).toEqual(args);
	await expect(tool.execute({ ...input, path: "https://example.invalid/a.png" }, api)).rejects.toThrow();
});

test.each(["C:\\Pi\\uploads", "\\\\server\\share\\uploads"])("checks uploads using Windows folder rules: %s", async folder => {
	const tool = extension(folder).tools.find(t => t.name === "son__genui__media");
	const path = `${folder}\\session\\chart.png`;
	expect((await tool.execute({ ...input, path }, api)).structuredOutput).toContain(JSON.stringify(path));
	const other = `${folder}\\other\\..\\session\\chart.png`;
	await expect(tool.execute({ ...input, path: other }, api)).rejects.toThrow(/this session.s uploads/i);
});

test.each([
	["media", "/home/test/uploads/other/chart.png", /this session.s uploads/i],
	["media", "/home/test/uploads/other/../session/chart.png", /this session.s uploads/i],
	["media", "/home/test/uploads/session/nested/chart.png", /this session.s uploads/i],
	["media", "/home/test/work/image.png", /project_media.*explicitly/i],
	["project_media", input.path, /son__genui__media/],
	["project_media", "/home/test/work-other/image.png", /outside.*working folder/i],
	["project_media", "/home/test/work/../image.png", /outside.*working folder/i],
	["media", "/home/test/uploads/session/image.svg", /supported/i],
])("%s declines the wrong path without disclosing it: %s", async (route, path, reason) => {
	const tool = extension().tools.find(t => t.name === `son__genui__${route}`);
	const result = tool.execute({ ...input, path }, api);
	await expect(result).rejects.toThrow(reason);
	await expect(result).rejects.not.toThrow(/\/home/);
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

const request = { requestRef: project.projectRef, kind: "video", label: "Recorded demonstration" };
test("a media request is a label and reference, never a location or approval", () => {
	expect(readMedia(JSON.stringify(request))).toEqual(request);
	for (const patch of [
		{ path: input.path }, { projectRef: project.projectRef }, { requestRef: input.path }, { url: "https://example.invalid" },
		{ label: "Open /private/recording.mov" }, { caption: "C:\\private\\recording.mov" }, { label: "https://example.invalid" },
		{ person: "reader" }, { mode: "session" }, { kind: "audio" }, { label: " " },
	]) expect(() => readMedia(JSON.stringify({ ...request, ...patch }))).toThrow();
});
