import { PageConnection, useAction, useHeld, useMe, useRegistry, type PlainAccess } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useReducer, useState } from "react";
import { flushSync } from "react-dom";
import { InlineDisplay, type DisplayPolicy } from "./media-display.ts";

const params = {};
const members = ["current"] as const;
type Sample = { api: PlainAccess<typeof InlineDisplay>; person: string; start: number; now: number; revision: number };
export type DisplayWatch = { api: Sample["api"]; policy: DisplayPolicy; person: string } | { message: string };

export function useInlineDisplay(): DisplayWatch {
	const me = useMe();
	const person = me?.kind === "person" ? me.person : undefined;
	const connection = useRegistry(PageConnection);
	const held = useHeld(InlineDisplay, person ? params : undefined, members);
	const api = held.kind === "ready" ? held.held.plain : undefined;
	const policy = held.kind === "ready" ? held.held.data.current : undefined;
	const { overlap } = useAction(api);
	const [sample, setSample] = useState<Sample | null>();
	const [suspended, suspend] = useState(false);
	const [visit, refresh] = useReducer(n => n + 1, 0);
	useLayoutEffect(() => {
		function freeze() { flushSync(() => { setSample(undefined); suspend(true); }); }
		function resume() { suspend(false); refresh(); }
		function show(event: PageTransitionEvent) { if (event.persisted) resume(); }
		document.addEventListener("freeze", freeze);
		document.addEventListener("resume", resume);
		window.addEventListener("pagehide", freeze);
		window.addEventListener("pageshow", show);
		return () => {
			document.removeEventListener("freeze", freeze);
			document.removeEventListener("resume", resume);
			window.removeEventListener("pagehide", freeze);
			window.removeEventListener("pageshow", show);
		};
	}, []);
	useLayoutEffect(() => {
		if (!api || !person || connection !== "connected" || suspended) { setSample(undefined); return; }
		let cancelled = false;
		const start = performance.now();
		void overlap(ctx => api.sync({}, ctx)).then(result => {
			if (!cancelled) setSample(result.kind === "done" ? { api, person, start, ...result.value } : null);
		});
		return () => { cancelled = true; };
	}, [api, person, overlap, policy?.revision, connection, suspended, visit]);
	const valid = sample && sample.api === api && sample.person === person && sample.revision === policy?.revision;
	const remaining = valid && policy?.until != null ? policy.until - sample.now - (performance.now() - sample.start) : undefined;
	useLayoutEffect(() => {
		if (remaining === undefined) return;
		const timer = setTimeout(refresh, Math.max(50, Math.ceil(remaining)));
		return () => clearTimeout(timer);
	}, [sample, remaining === undefined, visit]);
	if (!person || sample === null || held.kind === "failed" || held.kind === "unavailable")
		return { message: "Inline display settings unavailable." };
	if (connection !== "connected" || suspended) return { message: "Connect to Pi to check inline display." };
	if (!valid || !policy || (remaining !== undefined && remaining <= 0)) return { message: "Checking inline display…" };
	return { api, policy, person };
}
