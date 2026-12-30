import { checkValue, obj, withAbortSignal, type Context, type Host, type NativeWatchable,
	type PiRoamPrincipal, type Reference, type Static } from "@earendil-works/pi-roam/v1";
import { PageConnection, type Action } from "@earendil-works/pi-roam/v1/web";
import { LiveAddress, LiveChange, LiveChanged, LiveEdit, LiveState, type LiveSnapshot } from "./live-state.ts";

const Address = obj(LiveAddress);
type Status = { kind: "loading" | "unavailable" } | { kind: "ready"; data: LiveSnapshot; editable: boolean; pending: boolean };
type Link = Pick<Host<PiRoamPrincipal>, "registry" | "hold" | "get">;
type Held = {
	scope: AbortController;
	ref?: Reference<typeof LiveState>;
	members?: AbortController;
	data?: LiveSnapshot;
	rights?: boolean;
};

/** One mount, one session/object scope. Use the mounting page's useAction().overlap and dispose before changing scope. */
export function bindLiveState(host: Link, address: Static<typeof Address>, publish: (value: Status) => void, action: Action["overlap"]) {
	const lifetime = new AbortController();
	const key = { ...address };
	let connection: { readonly value: string } | undefined;
	let online = false;
	let held: Held | undefined;
	let generation: AbortController | undefined;
	let status: Status = { kind: "loading" };
	const show = (value: Status) => { status = value; if (!lifetime.signal.aborted) publish(value); };
	function connected() {
		if (!online || lifetime.signal.aborted) return false;
		try { return connection?.value === "connected"; } catch { return false; }
	}
	function invalidate(kind: "loading" | "unavailable") {
		generation?.abort(); generation = undefined;
		show({ kind });
	}
	function detach(kind: "loading" | "unavailable") {
		const last = held; held = undefined;
		invalidate(kind);
		last?.scope.abort(); last?.members?.abort(); last?.ref?.release();
	}
	async function run<T>(signal: AbortSignal, call: (ctx: Context) => T | Promise<T>): Promise<T> {
		const answer = await action(ctx => {
			signal.throwIfAborted();
			const linked = ctx.abortSignal ? AbortSignal.any([signal, ctx.abortSignal]) : signal;
			return call(withAbortSignal(linked, ctx));
		});
		if (answer.kind !== "done") throw new Error("Live operation unavailable.");
		return answer.value;
	}
	async function observe<T>(source: NativeWatchable<T>, signal: AbortSignal, update: (value: T) => void, failed: () => void) {
		try {
			const watch = await run(signal, ctx => source.watch(ctx));
			if (signal.aborted) { await watch.stop(); return; }
			watch.start(async change => {
				if (signal.aborted) return;
				if (change.kind === "value") update(change.value);
				else failed(); // Recoverable: watch stays open with its last value; never display that value.
			});
			void watch.closed.then(() => { if (!signal.aborted) failed(); });
			try { update(source.value); } catch { failed(); }
		} catch { if (!signal.aborted) failed(); }
	}
	function readySource(binding: Held) {
		return binding === held && connected() && binding.ref?.state.value.kind === "live" &&
			binding.rights !== undefined && binding.data !== undefined;
	}
	const fresh = (binding: Held, attempt: AbortController) => generation === attempt && !attempt.signal.aborted && readySource(binding);

	function synchronize(binding: Held) {
		const ref = binding.ref;
		if (!ref || generation || !readySource(binding)) return;
		const attempt = generation = new AbortController();
		show({ kind: "loading" });
		void run(attempt.signal, ctx => ref.synchronize(ctx)).then(sync => {
			if (!fresh(binding, attempt)) return;
			if (binding.rights !== sync.editable) { invalidate("unavailable"); return; }
			const current = binding.data;
			const data = current && current.revision >= sync.snapshot.revision ? current : sync.snapshot;
			show({ kind: "ready", data, editable: sync.editable, pending: false });
		}, () => { if (generation === attempt) invalidate("unavailable"); });
	}
	function follow(binding: Held, ref: Reference<typeof LiveState>) {
		const finished = () => { if (held === binding) detach("unavailable"); };
		void observe(ref.state, binding.scope.signal, state => {
			if (held !== binding) return;
			if (state.kind !== "live") {
				binding.members?.abort(); binding.members = undefined;
				binding.rights = undefined; binding.data = undefined;
				invalidate(state.kind === "failed" ? "unavailable" : "loading");
				return;
			}
			if (binding.members) return;
			const signal = (binding.members = new AbortController()).signal;
			void observe(ref.editable, signal, rights => {
				if (binding.rights !== rights) invalidate("loading");
				binding.rights = rights;
				synchronize(binding);
			}, () => { binding.rights = undefined; invalidate("unavailable"); });
			void observe(ref.current, signal, data => {
				binding.data = data ?? undefined;
				if (!data) { invalidate("unavailable"); return; }
				if (status.kind === "ready" && readySource(binding) && data.revision >= status.data.revision)
					show({ ...status, data });
				else synchronize(binding);
			}, () => { binding.data = undefined; invalidate("unavailable"); });
		}, finished);
	}
	function attach() {
		if (!connected()) { detach("loading"); return; }
		if (held) return;
		const binding: Held = { scope: new AbortController() };
		held = binding;
		void run(binding.scope.signal, ctx => host.hold(LiveState, key, ctx)).then(ref => {
			if (held !== binding) { ref.release(); return; }
			if (!connected()) { ref.release(); detach("loading"); return; }
			binding.ref = ref;
			follow(binding, ref);
		}, () => { if (held === binding) detach("unavailable"); });
	}

	if (checkValue(Address, key)) show({ kind: "unavailable" });
	else {
		show(status);
		void run(lifetime.signal, ctx => host.registry(PageConnection, ctx)).then(source => {
			if (lifetime.signal.aborted) return;
			connection = source;
			void observe(source, lifetime.signal, state => { online = state === "connected"; attach(); },
				() => { online = false; detach("unavailable"); });
		}, () => detach("unavailable"));
	}

	return {
		async change(value: Static<typeof LiveChange>): Promise<Static<typeof LiveChanged> | undefined> {
			const binding = held, attempt = generation;
			if (!binding || !attempt || !fresh(binding, attempt) || status.kind !== "ready" || !status.editable ||
				status.pending || checkValue(LiveChange, value)) return;
			show({ ...status, pending: true });
			try {
				const result = await run(attempt.signal, async ctx => {
					const edit = await host.get(LiveEdit, { session: key.session }, ctx);
					try {
						if (!fresh(binding, attempt) || edit.state.value.kind !== "live") return;
						return await edit.change({ id: key.id, change: value }, ctx);
					} finally { edit.release(); }
				});
				return fresh(binding, attempt) ? result : undefined;
			} catch {
				if (fresh(binding, attempt)) {
					invalidate("unavailable"); synchronize(binding);
					throw new Error("Live change not confirmed. Check the current list before editing again.");
				}
			} finally {
				if (fresh(binding, attempt) && status.kind === "ready") show({ ...status, pending: false });
			}
		},
		dispose() { lifetime.abort(); detach("unavailable"); },
	};
}
