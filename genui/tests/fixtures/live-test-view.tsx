// Copied into the disposable plugin only. No real GenUI UI is registered by M0.
import { useLayoutEffect, useRef, useState } from "react";
import { uuidv7, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { useAction, useHost } from "@earendil-works/pi-roam/v1/web";
import { bindLiveState } from "./live-state-binding.ts";
import { LiveEdit, LiveState } from "./live-state.ts";

type State = Parameters<Parameters<typeof bindLiveState>[2]>[0];
type NativeLink = Parameters<typeof bindLiveState>[0];
type Control = { gate?: string; entered?: string; resume?: () => void; replies: string[]; watchStarts?: number; syncReplies?: number;
	inject?: (kind: "failed" | "null" | "recover") => void; rawState?: () => string };
const ctl = () => (window as Window & { liveControl: Control }).liveControl;
async function gate(trigger: string) {
	const c = ctl();
	if (!c || c.gate !== trigger) return;
	c.entered = trigger;
	await new Promise<void>(resolve => { c.resume = () => { c.gate = undefined; c.resume = undefined; resolve(); }; });
}

function watched<T extends object>(value: T, key: string, wrap: (original: (...args: never[]) => unknown) => unknown): T {
	return new Proxy(value, { get(target, property) {
		const got = Reflect.get(target, property, target);
		return property === key ? wrap(got.bind(target)) : typeof got === "function" ? got.bind(target) : got;
	} });
}

export function LiveTestView({ session }: { session: SessionId }) {
	const host = useHost<PiRoamPrincipal>();
	const { overlap } = useAction();
	const id: string | undefined = JSON.parse(sessionStorage.getItem("fixture-live-ids") ?? "{}")[session];
	const [state, setState] = useState<State>({ kind: "loading" });
	const [label, setLabel] = useState("");
	const binding = useRef<ReturnType<typeof bindLiveState> | null>(null);
	useLayoutEffect(() => {
		setState({ kind: "loading" }); setLabel("");
		if (!id) return;
		const observed: NativeLink = {
			registry: host.registry.bind(host),
			hold: (...args) => {
				const ref = host.hold(...args);
				if (args[0].name !== LiveState.name) return ref;
				return new Proxy(watched(ref, "synchronize", run => async (...call: never[]) => {
					await gate("sync");
					const answer = await run(...call);
					await gate("sync-reply");
					const control = ctl(); control.syncReplies = (control.syncReplies ?? 0) + 1;
					return answer;
				}), {
					get(target, property) {
						const value = Reflect.get(target, property, target);
						if (property !== "current") return value;
						return watched(value, "watch", watch => async (...args: never[]) => {
							const actual = await watch(...args) as object;
							return watched(actual, "start", start => (listener: (frame: unknown) => void) => {
								const control = ctl();
								control.watchStarts = (control.watchStarts ?? 0) + 1;
								control.rawState = () => ref.state.value.kind;
								control.inject = kind => listener(kind === "failed" ? { kind, error: new Error("Fixture watch fault") } : {
									kind: "value", value: kind === "null" ? null : value.value, ops: [], retired: false,
								});
								return start(listener as never);
							});
						});
					},
				});
			},
			get: async (...args) => {
				if (args[0].name !== LiveEdit.name) return host.get(...args);
				await gate("send");
				const ref = await host.get(...args);
				return watched(ref, "change", run => async (...call: never[]) => {
					const answer = await run(...call);
					await gate("reply");
					return answer;
				});
			},
		};
		const scoped = bindLiveState(observed, { session, id }, next => {
			if (next.kind !== "ready" || !next.editable) setLabel("");
			setState(next);
		}, overlap);
		binding.current = scoped;
		return () => { binding.current = null; scoped.dispose(); };
	}, [host, session, id, overlap]);
	return id ? <section data-live-fixture={state.kind} data-live-scope={session}>
		<b>Shared · Live</b>
		{state.kind === "ready" && <><span data-live-revision={state.data.revision}>{state.data.title}</span>
			<span data-live-items="">{state.data.items.map(item => item.label).join(" | ")}</span>
			<input data-live-input="" value={label} aria-label="Fixture item" disabled={!state.editable || state.pending} onChange={event => setLabel(event.currentTarget.value)} />
			<button data-live-add="" disabled={!state.editable || state.pending || !label} onClick={() => {
				void binding.current?.change({ kind: "add", item: uuidv7(), label }).then(answer => {
					ctl()?.replies.push(answer?.status ?? "ignored");
					if (answer?.status === "applied") setLabel("");
				}, () => ctl()?.replies.push("not confirmed"));
			}}>Add</button>
		</>}
	</section> : null;
}
