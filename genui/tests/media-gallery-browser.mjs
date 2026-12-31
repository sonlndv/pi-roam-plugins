import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { BACKGROUND_CONTEXT as context, callerKeyOf, until, uuidv7, withTicks } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { Gives, OneThing, Things, makeWorkspace } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { AgentConversation, AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, PHONE, TEST_MODEL_PROVIDER, ids, openPage, owner, targetPath, testModelProvider } from "@earendil-works/pi-roam/v1/testing";

if (BROWSER_SKIP) throw new Error(BROWSER_SKIP);
const root = await mkdtemp(join(tmpdir(), "genui-media-gallery-"));
const plugin = join(root, "plugin");
const gallery = '[data-media-gallery="compare"]';
const carousel = '[data-media-gallery="carousel"]';
const grid = '[data-media-gallery="grid"]';
const inline = '[data-genui-inline-setting="inline"]';
const once = `${inline} [data-inline-display-action="once"]`;
const anchor = "Compare the light and dark references.";
const prose = "This paragraph separates the comparison from the standalone image.";
const tail = "End of the gallery transcript.";
const labels = ["Light reference", "Dark reference", "Standalone reference"];
const names = ["light", "dark", "standalone"].map(name => `12345678-gallery-${name}.png`);
const screenshots = process.env.GENUI_MEDIA_GALLERY_SCREENSHOTS;
const fence = (path, label, kind = "image") => "```genui-media\n" + JSON.stringify({ path, label, kind }) + "\n```";

async function compare(name, viewport, narrow, four = false) {
	const mixed = name === "mixed";
	const initial = narrow ? carousel : gallery;
	const overview = narrow ? grid : gallery;
	const t = await openPage({ plugins: [plugin, TEST_MODEL_PROVIDER], as: owner, viewport }, context);
	try {
		const { browser: b, server, as } = t;
		const view = (fn, ...args) => b.evaluate(`(${fn})(${args.map(arg => JSON.stringify(arg)).join(",")})`);
		async function wait(message, probe) {
			for (let i = 0; i < 130; i++) {
				const result = await probe();
				if (result) return result;
				await new Promise(resolve => setTimeout(resolve, 80));
			}
			throw new Error(`${name}: timed out waiting for ${message}\n${(await b.text("body")).slice(-1200)}`);
		}
		async function reveal(selector, text = null, fallback = null) {
			let previous;
			return wait(selector, async () => {
				const state = await view((selector, text, fallback) => {
					const match = [...document.querySelectorAll(selector)].find(el =>
						text === null || el.getAttribute("aria-label") === text || el.textContent.trim() === text);
					const target = match ?? (fallback && document.querySelector(fallback));
					const scroller = target?.closest("[data-transcript-scroller]");
					if (!scroller) return false;
					const pane = scroller.getBoundingClientRect(), box = target.getBoundingClientRect();
					const top = Math.max(0, pane.top), bottom = Math.min(innerHeight, pane.bottom);
					if (bottom <= top || !box.width || !box.height) return false;
					const x = pane.left + pane.width / 2, y = (top + bottom) / 2;
					const hitX = box.left + box.width / 2;
					const hitY = Math.max(top + 1, Math.min(bottom - 1, box.top + box.height / 2));
					if (match && !match.disabled && box.bottom > top && box.top < bottom &&
						match.contains(document.elementFromPoint(hitX, hitY))) return { x: hitX, y: hitY };
					if (!scroller.contains(document.elementFromPoint(x, y))) return false;
					return { x, y, deltaY: Math.round(box.top + Math.min(30, box.height / 2) - y) };
				}, selector, text, fallback);
				if (state && !("deltaY" in state)) return state;
				const next = state && JSON.stringify(state);
				if (next && next === previous && state.deltaY) {
					await b.call("Input.dispatchMouseEvent", { type: "mouseWheel", deltaX: 0, ...state });
					previous = null;
				} else previous = next;
				return false;
			});
		}

		async function checkMosaic(selector, count) {
			const tiles = await wait("visible mosaic", () => view((selector, count) => {
				const images = [...document.querySelectorAll(selector + " img")];
				if (images.length !== count || images.some(img => !img.naturalWidth || !img.clientWidth)) return false;
				return images.map(img => ({
					image: img.getBoundingClientRect().toJSON(),
					tile: img.closest("figure").getBoundingClientRect().toJSON(),
				}));
			}, selector, count));
			const gap = tiles[1].image.left - tiles[0].image.right;
			console.log(`${name}: image gap ${gap.toFixed(1)}px`);
			assert.ok(gap >= 4 && gap <= 8, `${name}: adjacent images have a 4 to 8px gap`);
			for (const { image, tile } of tiles) {
				assert.ok(Math.abs(image.width - tile.width) <= 1, `${name}: image fills its tile`);
				assert.ok(Math.abs(image.height - image.width * 9 / 16) <= 1, `${name}: original proportions`);
			}
			if (count === 4) {
				const rowGap = tiles[2].tile.top - tiles[0].tile.bottom;
				assert.ok(rowGap >= 4 && rowGap <= 8, "Grid has two closely spaced rows");
			}
		}

		const by = { kind: "person", person: as.person };
		const keep = (await server.host.registry(MachineConnections, context)).value;
		const { pi, session, folder } = await server.host.root(async ctx => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const machine = await until((await ctx.get(OneThing, { kind: ThisDevice.name })).thing, Boolean, ctx);
			const { workspace: session } = await makeWorkspace(things, SessionWorkspace, {
				workspace: pi, name: `Media comparison (${name})`, by,
				input: { location: { kind: "folder", location: { machine, folder: server.home } } },
			}, ctx);
			const at = await reachMachine(things, keep, session, machine, ctx);
			assert.ok(at);
			return { pi, session, folder: join(at.uploads, session) };
		}, context);
		await mkdir(folder, { recursive: true });
		const pngs = await view(colors => colors.map(color => {
			const canvas = document.createElement("canvas");
			canvas.width = 640;
			canvas.height = 360;
			const ctx = canvas.getContext("2d");
			ctx.fillStyle = color;
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			return canvas.toDataURL("image/png").split(",")[1];
		}), ["#f4eee0", "#20263b", "#b0c5ad"]);
		const paths = names.map(file => join(folder, file));
		await Promise.all(paths.map((path, i) => writeFile(path, Buffer.from(pngs[i], "base64"))));
		const clip = join(folder, "12345678-between.webm");
		if (mixed) await cp("tests/fixtures/silent-preview.webm", clip);
		const provider = await testModelProvider(server, { workspace: pi, by: as, script: [[
			anchor, fence(paths[0], labels[0]), ...(mixed ? [fence(clip, "Middle clip", "video")] : []), fence(paths[1], labels[1]), ...(four ? [fence(paths[2], labels[2]), fence(paths[0], labels[0])] : [prose, fence(paths[2], labels[2])]),
			...Array.from({ length: 24 }, (_, i) => `Transcript continuation ${i + 1}.`), tail,
		].join("\n\n")] }, context);
		const agent = await server.host.root(async ctx => {
			const gives = await ctx.get(Gives, { workspace: session, callerKey: callerKeyOf(by) });
			return Object.entries(await until(gives.answers, list => Object.values(list).some(row => row.kind === AgentKind.name), ctx)).find(([, row]) => row.kind === AgentKind.name)[0];
		}, context);
		const client = await server.client(as, context);
		await client.root(async ctx => {
			await withTicks(await ctx.get(AgentKind.contract, { workspace: session, thing: agent }), "configure")
				.setModel({ conversation: "1", model: { provider, model: ids.model("faux-1"), thinking: "off" } }, ctx);
			await withTicks(await ctx.get(AgentConversation, { session, conversation: "1" }), "send")
				.submit({ parts: ["Compare the images."], whenBusy: "followUp", requestId: uuidv7() }, ctx);
		}, context);
		await t.open(targetPath([pi, session], { kind: "workspace", workspace: session }));
		await wait("complete answer", () => view(tail => document.body.textContent.includes(tail), tail));
		await reveal(once, null, "[data-genui-media]");

		const transfers = () => view(names => names.map(name =>
			performance.getEntriesByType("resource").filter(r => r.initiatorType === "img" && r.name.includes(name))
				.map(r => r.startTime)), names);
		assert.deepEqual(await transfers(), [[], [], []], `${name}: no image request before consent`);
		assert.equal(await view(inline => document.querySelectorAll(inline).length, inline), 1);
		assert.equal(await view(() => document.querySelectorAll("[data-genui-media] img").length), 0);
		assert.equal(await view(() => [...document.querySelectorAll("[data-genui-media] figcaption")]
			.filter(el => !el.closest("[hidden], [inert]")).length), four || mixed ? 4 : 3);
		assert.equal(await view(() => [...document.querySelectorAll("[data-media-gallery] button")].some(button =>
			["Next image", "Previous image", "Grid", "Carousel", "Compare"].includes(
				button.getAttribute("aria-label") ?? button.textContent.trim()))), false, `${name}: no controls before consent`);

		if (mixed) {
			assert.equal(await view(() => document.querySelectorAll("[data-genui-media] video").length), 0);
			await b.click(once);
			const next = carousel + ' button[aria-label="Next slide"]';
			const prev = carousel + ' button[aria-label="Previous slide"]';
			const first = carousel + ' img[alt="Light reference"]';
			const video = carousel + ' video';
			await wait("one mixed carousel", () => view(sel => document.querySelector(sel)?.querySelectorAll("figure").length === 3, carousel));
			await reveal(first);
			assert.equal(await view(() => document.querySelector("video") !== null), false);
			await b.click(first);
			await wait("single native still", () => view(() => !!document.querySelector("[data-genui-picture] img")?.naturalWidth));
			await b.escape();
			await wait("return to mixed gallery", () => view(() => !document.querySelector("[data-genui-picture]")));
			await b.click(next);
			await wait("silent clip", () => view(sel => document.querySelector(sel)?.videoWidth > 0, video));
			assert.ok(await view(sel => {
				const v = document.querySelector(sel);
				return v.paused && v.controls && !v.autoplay && v.playsInline && !v.closest("figure").querySelector("button");
			}, video));
			assert.equal((await transfers())[1].length, 0, "last slide not loaded in advance");
			await view(async sel => {
				const v = document.querySelector(sel);
				v.muted = true;
				v.loop = true;
				await v.play();
			}, video);
			await wait("playback", () => view(sel => document.querySelector(sel).currentTime > .1, video));
			const {x, y} = await reveal(video);
			for (const dx of [120, 60, 0, -60, -120]) await b.call("Input.dispatchTouchEvent", {
				type: dx === 120 ? "touchStart" : "touchMove", touchPoints: [{ x: x + dx, y }],
			});
			await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
			await wait("swipe from playing video to final image", () => view(sel =>
				document.querySelector(sel + ' img[alt="Dark reference"]')?.naturalWidth > 0 &&
				document.querySelector(sel + ' [role=status]')?.textContent === "3 of 3", carousel));
			const pausedAt = await view(sel => {
				const v = document.querySelector(sel);
				return v.paused && v.currentTime;
			}, video);
			assert.ok(pausedAt > 0, "pause offscreen without rewinding");
			await b.click(prev);
			await wait("back on middle clip", () => view(sel => !document.querySelector(sel).closest("[inert]"), video));
			assert.ok(await view((sel, time) => {
				const v = document.querySelector(sel);
				return v.paused && v.currentTime === time;
			}, video, pausedAt));
			await view(sel => document.querySelector(sel).focus(), prev);
			await b.call("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
			await b.call("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
			await wait("keyboard return to first", () => view(sel => !document.querySelector(sel).closest("[inert]"), first));
			await view(sel => {
				const v = document.querySelector(sel);
				v.addEventListener("play", () => performance.mark("hidden-play"), { once: true });
				void v.play().catch(error => { if (error.name !== "AbortError") throw error; });
			}, video);
			await wait("late playback stops on a hidden slide", () => view(sel =>
				performance.getEntriesByName("hidden-play").length && document.querySelector(sel).paused, video));
			assert.deepEqual(b.errors, []);
			console.log("Verified mixed still, video, still with native expansion, lazy loading, swipe, pause, position and keyboard.");
			return;
		}

		const viewer = "[data-genui-picture]";
		const current = viewer + " [data-current] img[data-image-viewer-picture][alt]:not([alt=''])";
		const loaded = async label => {
			await wait("native preview of " + label, () => view((current, label) => {
				const img = document.querySelector(current);
				return img?.alt === label && img.naturalWidth > 0;
			}, current, label));
			await view(selector => Promise.all(document.querySelector(selector).getAnimations({subtree:true})
				.map(animation => animation.finished.catch(() => {}))), viewer);
			assert.equal(await view(() => !!document.querySelector("[data-genui-review], [data-ink], [data-review-action], [data-open-file]")), false);
			assert.equal(await view(selector => document.querySelectorAll(selector + " [inert] img").length, viewer), 0,
				"Native neighboring slots never render original URLs");
		};

		if (four) {
			await b.click(once);
			const step = async (index, label) => {
				await wait(`slide ${index}`, () => view((carousel, index, label) => {
					const group = document.querySelector(carousel);
					return group?.textContent.includes(index + " of 4") && [...group.querySelectorAll("img")].some(
						img => img.alt === label && img.naturalWidth && !img.closest("[inert]"));
				}, carousel, index, label));
			};
			const next = `${carousel} [aria-label="Next image"]`;
			await step(1, labels[0]);
			assert.deepEqual((await transfers()).map(row => row.length), [1,0,0]);
			await b.click(`${carousel} img[alt="${labels[0]}"]`);
			await loaded(labels[0]);
			assert.deepEqual((await transfers()).map(row => row.length), [1,0,0]);
			await b.click(viewer + ' [aria-label="Next image"]');
			await loaded(labels[1]);
			assert.deepEqual((await transfers()).map(row => row.length), [1,1,0]);
			await b.escape();
			await wait("closed after first visit", () => view(selector => !document.querySelector(selector), viewer));
			await step(2, labels[1]);
			await b.click(next);
			await step(3, labels[2]);
			await b.click(next);
			await step(4, labels[0]);
			assert.equal(await view(next => document.querySelector(next).getAttribute("aria-disabled"), next), "true");

			await b.click(`${carousel} [aria-label="Grid"]`);
			await checkMosaic(grid, 4);
			await b.click(`${grid} [aria-label="Carousel"]`);
			await step(4, labels[0]);

			const field = "[data-composer] [contenteditable=true]";
			const image = label => `${carousel} img[alt="${label}"]:not([inert] *, [hidden] *)`;
			const { readdir } = await import("node:fs/promises");
			const files = (await readdir(folder)).sort();
			await b.type(field, "Keep this gallery draft.");
			const draft = await b.text(field);
			assert.match(draft, /Keep this gallery draft\./);
			const point = await reveal(image(labels[0]));
			const scroll = () => view(carousel =>
				document.querySelector(carousel)?.closest("[data-transcript-scroller]")?.scrollTop, carousel);
			const before = await scroll();
			assert.equal(typeof before, "number");
			for (const type of ["mousePressed", "mouseReleased"])
				await b.call("Input.dispatchMouseEvent", { ...point, type, button: "left", clickCount: 1 });

			await loaded(labels[0]);
			assert.ok(await view(selector => document.querySelector(selector).textContent.includes("4 of 4"), viewer));
			await view(selector => { window.expandedGallery = document.querySelector(selector); }, viewer);
			for (const type of ["keyDown", "keyUp"])
				await b.call("Input.dispatchKeyEvent", { type, key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
			await loaded(labels[2]);
			assert.ok(await view(selector => document.querySelector(selector) === window.expandedGallery, viewer));
			await writeFile(paths[1], Buffer.concat([Buffer.from(pngs[1], "base64"), Buffer.from("changed")]));
			await b.click(viewer + ' [aria-label="Previous image"]');
			await wait("changed neighbor blocked", () => view(selector => {
				const popup = document.querySelector(selector);
				return popup?.textContent.includes("Picture unavailable") && !popup.querySelector("img, [data-open-file]");
			}, viewer));
			assert.equal(await view(selector => !!document.querySelector(selector), image(labels[1])), false,
				"An invalidated thumbnail must not remain visible in chat");
			await b.click(viewer + ' [aria-label="Next image"]');
			await loaded(labels[2]);
			await b.evaluate("history.back()");
			await wait("viewer closed", () => view(selector => !document.querySelector(selector), viewer));
			await step(3, labels[2]);
			await wait("focus on selected slide", () => view(selector =>
				document.activeElement === document.querySelector(selector)?.closest("button"), image(labels[2])));
			assert.ok(Math.abs((await scroll()) - before) <= 2, "Expanded navigation preserves transcript scroll");
			assert.equal(await b.text(field), draft);
			await b.click(image(labels[2]));
			await loaded(labels[2]);
			await writeFile(paths[2], Buffer.concat([Buffer.from(pngs[2], "base64"), Buffer.from("changed")]));
			await b.escape();
			await wait("preview closed", () => view(selector => !document.querySelector(selector), viewer));
			await b.click(image(labels[2]));
			await wait("changed picture refused on reopen", () => view(selector =>
				document.querySelector(selector)?.textContent.includes("Picture unavailable"), viewer));
			await b.escape();
			await wait("failed preview closed", () => view(selector => !document.querySelector(selector), viewer));
			await wait("reject changed original", () => view(() => [...document.querySelectorAll("[data-media-gallery] button")]
				.some(button => button.textContent.trim() === "Retry preview" && !button.closest("[inert]"))));
			assert.deepEqual((await readdir(folder)).sort(), files, "Viewing images never uploads a copy");
			assert.deepEqual(b.errors, []);
			console.log("Verified four slides, repeat occurrence, end stop and view-only native navigation and file identity.");
			return;
		}
		const position = () => view(anchor => {
			const p = [...document.querySelectorAll("[data-transcript-scroller] p")].find(el => el.textContent === anchor);
			const scroller = p?.closest("[data-transcript-scroller]");
			const caption = document.querySelector("[data-genui-media] figcaption");
			const rect = scroller?.getBoundingClientRect();
			return scroller && { scroll: scroller.scrollTop, top: p.getBoundingClientRect().top,
				visible: p.getBoundingClientRect().top >= rect.top && p.getBoundingClientRect().bottom <= rect.bottom,
				inView: caption.getBoundingClientRect().bottom >= rect.top && caption.getBoundingClientRect().top <= rect.bottom };
		}, anchor);
		const before = await position();
		assert.ok(before);
		await view((once, gallery, labels) => {
			document.querySelector(once).addEventListener("click", () => {
				performance.mark("gallery-consent");
				function frame() {
					const imgs = [...document.querySelectorAll(`${gallery} img`)].filter(img => labels.includes(img.alt));
					if (imgs.length !== labels.length || imgs.some(img => !img.complete || !img.naturalWidth)) {
						requestAnimationFrame(frame);
						return;
					}
					Promise.all(imgs.map(img => img.decode())).then(() =>
						requestAnimationFrame(() => requestAnimationFrame(() => performance.mark("gallery-painted"))));
				}
				requestAnimationFrame(frame);
			}, { capture: true, once: true });
		}, once, initial, labels.slice(0, narrow ? 1 : 2));
		await b.click(once);
		const timing = await wait("decoded gallery images painted", () => view(() => {
			const consent = performance.getEntriesByName("gallery-consent")[0]?.startTime;
			const painted = performance.getEntriesByName("gallery-painted")[0]?.startTime;
			return painted === undefined ? null : { consent, ms: painted - consent };
		}));
		const after = await position();
		assert.ok(after && (before.visible ? Math.abs(after.scroll - before.scroll) <= 2 && Math.abs(after.top - before.top) <= 2 : after.inView),
			`${name}: approval moved the transcript (${JSON.stringify({ before, after })})`);

		if (narrow) {
			const button = label => reveal(`${carousel} button`, label);
			const click = async point => {
				await b.call("Input.dispatchMouseEvent", { ...point, type: "mousePressed", button: "left", clickCount: 1 });
				await b.call("Input.dispatchMouseEvent", { ...point, type: "mouseReleased", button: "left", clickCount: 1 });
			};
			const image = index => `${carousel} img[alt="${labels[index]}"]`;
			const slide = index => wait(`slide ${index + 1} of 2`, () => view((carousel, image, status) => {
				const group = document.querySelector(carousel);
				const img = document.querySelector(image);
				return img?.naturalWidth > 0 && !img.closest("[inert], [hidden]") &&
					[...group.querySelectorAll('[role="status"]')].some(el => el.textContent.trim() === status);
			}, carousel, image(index), `${index + 1} of 2`));

			await slide(0);
			assert.deepEqual((await transfers()).slice(0, 2).map(row => row.length), [1, 0], `${name}: unseen slide not requested`);
			const next = await button("Next image");
			await view(({ x, y }) => {
				document.elementFromPoint(x, y).closest("button").addEventListener("click", () =>
					performance.mark("gallery-next"), { capture: true, once: true });
			}, next);
			await click(next);
			await slide(1);
			await click(await button("Previous image"));
			await slide(0);

			await view(({ x, y }) => document.elementFromPoint(x, y).closest("button").focus({ preventScroll: true }),
				await button("Next image"));
			const arrow = { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 };
			await b.call("Input.dispatchKeyEvent", { ...arrow, type: "keyDown" });
			await b.call("Input.dispatchKeyEvent", { ...arrow, type: "keyUp" });
			await slide(1);

			const { x, y } = await reveal(image(1));
			const touch = (type, dx) => b.call("Input.dispatchTouchEvent", {
				type, touchPoints: dx === undefined ? [] : [{ x: x + dx, y }],
			});
			await touch("touchStart", -70);
			for (const dx of [-35, 0, 35, 70]) await touch("touchMove", dx);
			await touch("touchEnd");
			await slide(0);

			if (screenshots) await b.screenshot(join(screenshots, "swipe.png"));
			assert.ok(!await view(() => document.querySelector("[data-genui-picture]") !== null), "Swipe must not open viewer");
			await b.click(image(0));
			await loaded(labels[0]);
			const swipe = async dx => {
				const center = await view(selector => {
					const r = document.querySelector(selector).getBoundingClientRect();
					return {x:r.left + r.width / 2, y:r.top + r.height / 2};
				}, current);
				for (const f of [-.5, -.25, 0, .25, .5]) await b.call("Input.dispatchTouchEvent", {
					type: f === -.5 ? "touchStart" : "touchMove", touchPoints: [{x:center.x + dx*f, y:center.y}],
				});
				await b.call("Input.dispatchTouchEvent", { type:"touchEnd", touchPoints:[] });
			};
			await swipe(-220);
			await loaded(labels[1]);
			if (screenshots) await b.screenshot(join(screenshots, "expanded-phone.png"));
			const finger = (id, x) => ({ id, x, y: 320 });
			for (const [type, touchPoints] of [
				["touchStart", [finger(1, 115)]], ["touchStart", [finger(1, 115), finger(2, 205)]],
				["touchMove", [finger(1, 45), finger(2, 275)]], ["touchEnd", []],
			]) await b.call("Input.dispatchTouchEvent", { type, touchPoints });
			await wait("native zoom", () => view(selector => document.querySelector(selector)?.getBoundingClientRect().width > 380, current));
			await swipe(120);
			await loaded(labels[1]);
			await b.escape();
			await wait("native viewer closed", () => view(selector => !document.querySelector(selector), viewer));
			await slide(1);
			await click(await button("Grid"));
			await wait("grid overview", () => view(grid => Boolean(document.querySelector(grid)), grid));
		}

		await checkMosaic(overview, 2);
		await reveal("[data-genui-media] figcaption", labels[2]);
		await wait("standalone image decoded", () => view(label =>
			document.querySelector(`[data-genui-media] img[alt="${label}"]`)?.naturalWidth > 0, labels[2]));
		const requests = await transfers();
		assert.deepEqual(requests.map(row => row.length), [1, 1, 1], `${name}: one image request per item`);
		assert.ok(requests.every(([start]) => start >= timing.consent), `${name}: no transfer starts before approval`);
		if (narrow) {
			const nextAt = await view(() => performance.getEntriesByName("gallery-next")[0]?.startTime);
			assert.ok(requests[1][0] >= nextAt, `${name}: second slide transfer starts after navigation`);
		}

		const layout = await view((gallery, labels, prose) => {
			const groups = [...document.querySelectorAll(gallery)];
			const captions = [...document.querySelectorAll("[data-genui-media] figcaption")];
			const paragraph = [...document.querySelectorAll("p")].find(el => el.textContent === prose);
			const matches = labels.map(label => captions.find(el => el.textContent === label));
			if (!paragraph || matches.some(el => !el)) return null;
			const [a, b, single] = matches.map(el => el.closest("[data-genui-media]"));
			const order = [a, b, paragraph, single];
			const r = el => el.getBoundingClientRect().toJSON();
			return {
				count: groups.length,
				pair: [a, b].every(el => groups[0]?.contains(el)) && !single.closest(gallery),
				inOrder: order.slice(1).every((el, i) => order[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING),
				a: r(a), b: r(b), pane: r(groups[0] ?? a),
				threshold: 28 * parseFloat(getComputedStyle(document.documentElement).fontSize),
			};
		}, overview, labels, prose);
		assert.ok(layout && layout.count === 1 && layout.pair && layout.inOrder, `${name}: gallery, prose, singleton in order`);
		const { a, b: second, pane, threshold } = layout;
		assert.ok(a.width > 0 && Math.abs(a.width - second.width) <= 1, `${name}: equal item widths`);
		const columns = a.right <= second.left + 1 && Math.abs(a.top - second.top) <= 1;
		if (narrow) {
			assert.ok(columns || a.bottom <= second.top + 1, `${name}: grid items do not overlap`);
		} else {
			assert.ok(pane.width >= threshold && columns, `${name}: two comparison columns`);
		}
		if (screenshots) {
			await reveal(overview);
			await b.screenshot(join(screenshots, `media-gallery-${name}.png`));
		}
		assert.deepEqual(b.errors, []);
		console.log(`${name}: ${requests.flat().length} image requests; approval to ${narrow ? "first slide" : "pair"} paint ${timing.ms.toFixed(1)} ms`);
	} finally {
		await t.close(context);
	}
}

try {
	await cp(process.cwd(), plugin, { recursive: true, filter: path =>
		!relative(process.cwd(), path) || /^(?:v2|dist|plugin\.json|package\.json|[a-z-]+\.(?:module\.css|tsx?))$/.test(relative(process.cwd(), path).split("/")[0]) });
	const manifest = join(plugin, "plugin.json");
	await writeFile(manifest, JSON.stringify({ ...JSON.parse(await readFile(manifest, "utf8")), default: "on" }));
	if (screenshots) await mkdir(screenshots, { recursive: true });
	await compare("mixed", { ...PHONE, width: 375, height: 740 }, true);
	await compare("desktop", { width: 1280, height: 850, phone: false }, false);
	await compare("four", { width: 1280, height: 850, phone: false }, false, true);
	await compare("phone", { ...PHONE, width: 320, height: 640 }, true);
} finally {
	await rm(root, { recursive: true, force: true });
}
