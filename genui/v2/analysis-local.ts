import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { readAuthorized, refresh, sameSource, SourceProblem, upload, type Reader, type Review } from "./analysis-source.ts";
import type { Analysis } from "./types.ts";

export const ReadingSuspended = createContext(false);

type Local = Review & { edition: number; file?: Reader; checked?: string; paused?: boolean; stale?: string };
type Picker = (options: {
	multiple: false;
	types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<Reader[]>;
const message = (error: unknown) =>
	error instanceof SourceProblem ? error.message : "Select a valid CSV or query export up to 1 MiB.";

// Browser-host adapter. Keep both file capability and contents out of synced
// drafts, saved views and plugin-wide caches. Drop them on disconnect/unmount.
export function useAnalysisSource(spec: Analysis, drafting: boolean) {
	const suspended = useContext(ReadingSuspended);
	const [local, setLocal] = useState<Local>();
	const [opening, setOpening] = useState(false);
	const [problem, setProblem] = useState("");
	const [request, setRequest] = useState(0);
	const picker =
		typeof window === "undefined"
			? undefined
			: (window as Window & { showOpenFilePicker?: Picker }).showOpenFilePicker;
	const picking = useRef<AbortController | null>(null);
	useLayoutEffect(() => {
		if (suspended) setRequest(0);
		if (drafting || suspended) setOpening(false);
		return () => {
			picking.current?.abort();
			picking.current = null;
		};
	}, [drafting, suspended]);
	const paused = drafting || !!local?.paused || !!local?.pending;

	useLayoutEffect(() => {
		if (suspended || !local?.file || local.stale || opening) return;
		const owner = new AbortController();
		const { signal } = owner;
		const timer = window.setTimeout(
			async () => {
				try {
					const result = await refresh(local, local.file, paused, signal);
					if (!signal.aborted)
						setLocal({
							...local,
							current: result.current,
							pending: result.pending,
							checked: new Date().toISOString(),
						});
				} catch (error) {
					if (!signal.aborted) setLocal({ edition: local.edition, current: local.current, checked: local.checked, stale: message(error) });
				} finally {
					if (!signal.aborted) setRequest(0);
				}
			},
			request ? 0 : 30000,
		);
		return () => {
			owner.abort();
			window.clearTimeout(timer);
		};
	}, [local, paused, request, opening, suspended]);

	async function open(copy?: File) {
		if (suspended || drafting || picking.current || (!copy && !picker)) return;
		const owner = new AbortController();
		const { signal } = owner;
		picking.current = owner;
		setRequest(0);
		setProblem("");
		setOpening(true);
		try {
			const file = copy
				? undefined
				: (
						await picker!.call(window, {
							multiple: false,
							types: [
								{
									description: "CSV or GenUI query result",
									accept: { "text/csv": [".csv"], "application/json": [".json"] },
								},
							],
						})
					)[0];
			if (signal.aborted || (!copy && !file)) return;
			const current = copy ? await upload(copy, signal) : await readAuthorized(file!, signal);
			if (!signal.aborted) setLocal({ edition: (local?.edition ?? 0) + 1, current, file, checked: new Date().toISOString() });
		} catch (error) {
			if (!signal.aborted && !(error instanceof DOMException && error.name === "AbortError")) setProblem(message(error));
		} finally {
			if (!signal.aborted) {
				picking.current = null;
				setOpening(false);
			}
		}
	}

	return {
		data: local?.current ?? spec,
		edition: local?.edition ?? 0,
		local,
		paused,
		problem,
		opening,
		open,
		canWatch: !!picker,
		check: () => setRequest((n) => n + 1),
		pause: () => local && setLocal({ ...local, paused: !paused }),
		disconnect: () => local && setLocal({ edition: local.edition, current: local.current }),
		reset: () => {
			setLocal(undefined);
			setProblem("");
		},
		adopt: () => {
			if (local?.pending && !drafting && !local.stale)
				setLocal({
					...local,
					edition: sameSource(local.current, local.pending) ? local.edition : local.edition + 1,
					current: local.pending,
					pending: undefined,
				});
		},
	};
}
