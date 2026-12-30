import { checkValue } from "@earendil-works/pi-roam/v1";
import { plugin, slotOf, useAction, useHeld, useHost, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback } from "react";
import { PrivateState, StateKey, StateValue } from "./storage.ts";

// Share unsynced edits across mounts in this page only. No browser storage.
type Pending = { value: string; revision: number; status: string };
const edits = plugin("son.genui").pageSlot<Pending | null>("pending-state", { initial: null });
const saving = "Saving…";
const typingDelay = 700;
type Ack = { value: string; revision: number };
type Writer = { due: number; wake?: () => void; done?: Promise<Ack | undefined> };
// A card can unmount or have multiple mounts while the same page draft is live.
const writers = new WeakMap<object, Map<string, Writer>>();

export function usePrivateState(key: string) {
	const params = checkValue(StateKey, key) === undefined ? { key } : undefined;
	const hold = useHeld(PrivateState, params, ["current"]);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const current = held?.data.current;
	const { overlap } = useAction(held?.plain);
	const part = JSON.stringify([current?.person, key]);
	const [pending] = usePageSlot(edits, part);
	const host = useHost();
	const slot = slotOf(host, edits, part);

	function flush() {
		const writer = writers.get(host)?.get(part);
		if (!writer) return;
		writer.due = 0;
		writer.wake?.();
		return writer.done;
	}

	const save = useCallback(
		(value: string, mode?: "typing") => {
			if (!held || !current) return;
			let jobs = writers.get(host);
			if (!jobs) writers.set(host, jobs = new Map());
			const before = slot.read();
			const revision = before?.revision ?? current.revision;
			const due = mode === "typing" ? Date.now() + typingDelay : 0;
			const writer = jobs.get(part);
			slot.set({ value, revision, status: due ? "" : saving });
			if (writer) {
				writer.due = due;
				writer.wake?.();
				return;
			}

			// Hold the private reference and page reload guard from the start of
			// typing, not just once the quiet-period timer expires.
			const job: Writer = { due };
			jobs.set(part, job);
			job.done = overlap(async (ctx) => {
				for (;;) {
					const delay = job.due - Date.now();
					if (delay > 0) {
						await new Promise<void>((resolve) => {
							const timer = setTimeout(() => job.wake?.(), delay);
							job.wake = () => { clearTimeout(timer); job.wake = undefined; resolve(); };
						});
						continue;
					}
					const next = slot.read();
					if (!next) break;
					if (checkValue(StateValue, next.value) !== undefined) {
						jobs.delete(part);
						slot.set({ ...next, status: "Not synced: too large. Reduce the draft or remove saved views." });
						return;
					}
					const version = await held.plain.save({ value: next.value, revision: next.revision }, ctx);
					const latest = slot.read();
					if (!latest) break;
					if (version === 0) {
						jobs.delete(part);
						slot.set({ ...latest, status: "Not synced: another device changed this. Copy your edits before reloading." });
						return;
					}
					if (latest.value === next.value) {
						jobs.delete(part);
						slot.remove();
						return { value: next.value, revision: version };
					}
					slot.set({ ...latest, revision: version });
				}
				jobs.delete(part);
			}).then((result) => {
				if (result.kind === "done") return result.value;
				if (jobs.get(part) !== job) return;
				jobs.delete(part);
				const latest = slot.read();
				if (latest) slot.set({ ...latest, status: "Not synced. Edits are only on this page. Edit again to retry." });
			});
		},
		[held, current, overlap, slot, host, part],
	);
	// Unlike typing, a send must wait for a successful compare-and-swap. Keep
	// the acknowledged revision through both the reservation and its receipt.
	function committer() {
		let value = current?.value;
		let revision = current?.revision ?? 0;
		const staged = slot.read();
		const writing = staged && writers.get(host)?.get(part)?.done;
		let first = true;
		return async (before: string | null, after: string) => {
			if (first && staged?.value === before) {
				const ack = await (flush() ?? writing);
				if (!ack || ack.value !== before) throw new Error("The private draft did not sync. Review the latest text before sending.");
				({ value, revision } = ack);
			}
			first = false;
			if (!held || slot.read() || value !== before) throw new Error("Wait for your private draft to sync.");
			if (checkValue(StateValue, after) !== undefined) throw new Error("Reduce the size of this draft.");
			const result = await overlap((ctx) => held.plain.save({ revision, value: after }, ctx));
			if (result.kind === "failed")
				throw new Error("Could not confirm private state. Check the conversation before retrying.");
			if (!result.value) throw new Error("Draft changed elsewhere. Check the latest version before retrying.");
			// Another mount may have started editing while reservation was in flight.
			if (slot.read()) throw new Error("Local draft changed. Check unsynced edits before retrying.");
			revision = result.value;
			value = after;
		};
	}

	if (!current) {
		const status = params && hold.kind === "loading" ? "Loading private state…" : "Private state unavailable.";
		return { value: null, ready: false, save, flush, unsynced: false, status, committer, person: undefined };
	}
	return {
		value: pending?.value ?? current.value,
		newer: pending && current.revision > pending.revision ? current.value : undefined,
		ready: true,
		save,
		flush,
		unsynced: !!pending,
		status: pending?.status ?? "",
		committer,
		person: current.person,
	};
}
