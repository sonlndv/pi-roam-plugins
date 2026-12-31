import { expect, test, vi } from "vitest";
import { attachCopy } from "../marked-copy.ts";

function transfer() {
	return {
		current: vi.fn(() => true),
		allowed: vi.fn(async () => true),
		encode: vi.fn(async () => new File([], "marked.png")),
		upload: vi.fn(async () => ({kind:"landed", mention:{label:"marked.png"}})),
		append: vi.fn(() => true),
		signal: new AbortController().signal,
	};
}

test("a stale source, draft or grant never starts an upload", async () => {
	for (const key of ["allowed","current"]) {
		const route = transfer();
		route[key].mockReturnValue(false);
		expect((await attachCopy(route)).kind).toBe("blocked");
		expect(route.upload).not.toHaveBeenCalled();
		expect(route.append).not.toHaveBeenCalled();
	}
});

test("a changed route after encoding or while checking access stops delivery", async () => {
	const route = transfer();
	route.allowed.mockImplementation(async () => { route.current.mockReturnValue(false); return true; });
	expect((await attachCopy(route)).kind).toBe("blocked");
	expect(route.upload).not.toHaveBeenCalled();
});

test("a landed copy is not shared with a different draft or uploaded again on recovery", async () => {
	const route = transfer();
	route.allowed.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
	const result = await attachCopy(route);
	expect(result.kind).toBe("landed");
	expect(route.append).not.toHaveBeenCalled();
	route.append.mockReturnValueOnce(false);
	expect((await attachCopy(route, result.chip)).kind).toBe("landed");
	expect((await attachCopy(route, result.chip)).kind).toBe("added");
	expect(route.upload).toHaveBeenCalledTimes(1);
	expect(route.encode).toHaveBeenCalledTimes(1);
	expect(route.append).toHaveBeenCalledWith(result.chip);
});

test("a failed upload leaves the draft alone", async () => {
	const route = transfer();
	route.upload.mockResolvedValue({kind:"failed"});
	expect((await attachCopy(route)).kind).toBe("failed");
	expect(route.append).not.toHaveBeenCalled();
});
