import type { SessionId } from "@earendil-works/pi-roam/v1";
import { PageConnection, type PlainAccess, useAction, useHeld, useRegistry } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useReducer, useState } from "react";
import { flushSync } from "react-dom";
import { MediaPermissions } from "./media-permissions.ts";

export type Permissions = PlainAccess<typeof MediaPermissions>;
type Checkpoint = { api: Permissions; start: number; now: number; revision: number };

export function useMediaAccess(workspace: SessionId) {
	const connection = useRegistry(PageConnection);
	const hold = useHeld(MediaPermissions, { workspace }, ["current"]);
	const api = hold.kind === "ready" ? hold.held.plain : undefined;
	const current = hold.kind === "ready" ? hold.held.data.current : undefined;
	const { overlap } = useAction(api);
	const [clock, sample] = useState<Checkpoint | null>();
	const [suspended, suspend] = useState(false);
	const [visit, refresh] = useReducer(n => n + 1, 0);
	const [ticks, tick] = useReducer(n => n + 1, 0);
	useLayoutEffect(() => {
		function visible() { if (!document.hidden) refresh(); }
		function freeze() { flushSync(() => suspend(true)); }
		function resume() { suspend(false); }
		function restore(event: PageTransitionEvent) { if (event.persisted) resume(); }
		document.addEventListener("visibilitychange", visible);
		document.addEventListener("freeze", freeze);
		document.addEventListener("resume", resume);
		window.addEventListener("pagehide", freeze);
		window.addEventListener("pageshow", restore);
		return () => {
			document.removeEventListener("visibilitychange", visible);
			document.removeEventListener("freeze", freeze);
			document.removeEventListener("resume", resume);
			window.removeEventListener("pagehide", freeze);
			window.removeEventListener("pageshow", restore);
		};
	}, []);
	useLayoutEffect(() => {
		if (suspended || !api || connection !== "connected") { sample(undefined); return; }
		let cancelled = false;
		const start = performance.now();
		void overlap(ctx => api.sync({}, ctx)).then(result => {
			if (!cancelled) sample(result.kind === "done" ? { api, start, ...result.value } : null);
		});
		return () => { cancelled = true; };
	}, [api, overlap, connection, current?.revision, visit, suspended]);

	const grants = current?.grants.filter(grant => grant.until === null || (clock && grant.until - clock.now > performance.now() - clock.start)) ?? [];
	const first = grants.reduce((time, grant) => Math.min(time, grant.until ?? Infinity), Infinity);
	useLayoutEffect(() => {
		if (!clock || !Number.isFinite(first)) return;
		const timer = setTimeout(tick, Math.max(1, Math.ceil(first - clock.now - (performance.now() - clock.start))));
		return () => clearTimeout(timer);
	}, [first, clock, ticks]);
	if (suspended || connection !== "connected") return { message: "Connect to Pi to check media access." };
	if (hold.kind === "failed" || hold.kind === "unavailable" || clock === null) return { message: "Media access unavailable." };
	if (!api || !current || !clock || clock.api !== api || clock.revision > current.revision) return { message: "Checking media access…" };
	return { api, revision: current.revision, grants };
}
