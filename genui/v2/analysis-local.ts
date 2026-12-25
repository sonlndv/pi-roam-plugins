import { useEffect, useRef, useState } from "react";
import { readAuthorized, refresh, SourceProblem, upload, type Reader, type Review } from "./analysis-source.ts";
import type { Analysis } from "./types.ts";

type Local = Review & { file?: Reader; checked?: string; paused?: boolean; stale?: string };
type Picker = (options: {
	multiple: false;
	types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<Reader[]>;
const message = (error: unknown) =>
	error instanceof SourceProblem ? error.message : "Select a valid CSV or query export up to 1 MiB.";

// Browser-host adapter. Keep both file capability and contents out of synced
// drafts, saved views and plugin-wide caches. Drop them on disconnect/unmount.
export function useAnalysisSource(spec: Analysis, drafting: boolean) {
	const [local, setLocal] = useState<Local>();
	const [opening, setOpening] = useState(false);
	const [problem, setProblem] = useState("");
	const [request, setRequest] = useState(0);
	const picker =
		typeof window === "undefined"
			? undefined
			: (window as Window & { showOpenFilePicker?: Picker }).showOpenFilePicker;
	const blocked = useRef(false);
	useEffect(() => {
		blocked.current = drafting;
		return () => {
			blocked.current = true;
		};
	}, [drafting]);
	const paused = drafting || !!local?.paused || !!local?.pending;

	useEffect(() => {
		if (!local?.file || local.stale || opening) return;
		let valid = true;
		const timer = window.setTimeout(
			async () => {
				try {
					const result = await refresh(local, local.file, paused);
					if (valid)
						setLocal({
							...local,
							current: result.current,
							pending: result.pending,
							checked: new Date().toISOString(),
						});
				} catch (error) {
					if (valid) setLocal({ current: local.current, checked: local.checked, stale: message(error) });
				} finally {
					if (valid) setRequest(0);
				}
			},
			request ? 0 : 30000,
		);
		return () => {
			valid = false;
			window.clearTimeout(timer);
		};
	}, [local, paused, request, opening]);

	async function open(copy?: File) {
		if (drafting || opening || (!copy && !picker)) return;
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
			if (!copy && !file) return;
			const current = copy ? await upload(copy) : await readAuthorized(file!);
			if (!blocked.current) setLocal({ current, file, checked: new Date().toISOString() });
		} catch (error) {
			if (!(error instanceof DOMException && error.name === "AbortError")) setProblem(message(error));
		} finally {
			setOpening(false);
		}
	}

	return {
		data: local?.current ?? spec,
		local,
		paused,
		problem,
		opening,
		open,
		canWatch: !!picker,
		check: () => setRequest((n) => n + 1),
		pause: () => local && setLocal({ ...local, paused: !paused }),
		disconnect: () => local && setLocal({ current: local.current }),
		reset: () => {
			setLocal(undefined);
			setProblem("");
		},
		adopt: () => {
			if (local?.pending && !drafting && !local.stale)
				setLocal({ ...local, current: local.pending, pending: undefined });
		},
	};
}
