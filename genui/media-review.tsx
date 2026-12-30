import { Button } from "@earendil-works/elanor-react";
import { parentPath, pathParts, type SessionId } from "@earendil-works/pi-roam/v1";
import { Files } from "@earendil-works/pi-roam/v1/files";
import { PickRow, RowList, SheetFrame, useAction, useComponent, useHeld, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { FilePicker, FolderPicker } from "@earendil-works/pi-roam/v1/web/files";
import { useLayoutEffect, useRef, useState } from "react";
import { restoreMediaFocus } from "./media-access.tsx";
import type { Permissions } from "./media-watch.ts";
import type { MediaEnd, MediaQuery, MediaReview } from "./media-permissions.ts";
import styles from "./media.module.css";

const ends = [
	{ value: "hour", label: "In 1 hour" },
	{ value: "takeBack", label: "When I take it back" },
	{ value: "minutes", label: "In 15 minutes" },
	{ value: "hours", label: "In 4 hours" },
	{ value: "day", label: "In a day" },
	{ value: "week", label: "In a week" },
] as const;
const access = [{ value: "once", label: "Once" }, { value: "session", label: "This session" }] as const;

type Start = { value: string; label: string; path?: string };

type Stage =
	| { kind: "file"; root: Start }
	| { kind: "checking" | "unavailable" }
	| { kind: "folder"; file: string }
	| { kind: "confirm"; review: MediaReview };

type Props = {
	api: Permissions;
	workspace: SessionId;
	machineName: string;
	query: MediaQuery;
	version: number;
	close: () => void;
	issue: (decision: Omit<Parameters<Permissions["issue"]>[0], "display">) => void;
};

export function ReviewMedia(props: Props) {
	const { workspace, api, query, close } = props;
	const params = { workspace, machine: query.machine };
	const files = useHeld(Files, params, ["access"]);
	const access = files.kind === "ready" ? files.held.data.access : undefined;
	const location = useHeld(Files, access?.kind === "use" ? params : undefined, ["home"]);
	const [allowed, setAllowed] = useState<Set<string>>();
	const { overlap } = useAction(api);
	useLayoutEffect(() => {
		if (access?.kind !== "read") return;
		let cancelled = false;
		void overlap(ctx => api.readFolders(query, ctx)).then(result => {
			if (!cancelled) setAllowed(new Set(result.kind === "done" ? result.value : []));
		});
		return () => { cancelled = true; };
	}, [api, query, access?.kind, overlap]);
	if (files.kind === "loading" || (access?.kind === "read" && !allowed) || (access?.kind === "use" && location.kind === "loading")) {
		return <SheetFrame title="Review" onClose={close}><span role="status">Checking folders…</span></SheetFrame>;
	}
	const roots: Start[] = [];
	if (access?.kind === "read") {
		for (const path of access.folders) {
			if (allowed?.has(path)) roots.push({ value: `folder-${roots.length}`, label: path, path });
		}
	} else if (access && location.kind === "ready") {
		const { home } = location.held.data;
		roots.push({ value: "home", label: "Home" });
		if (home.kind === "found") {
			const root = pathParts(home.home)?.root;
			if (root && root !== home.home) roots.push({ value: "root", label: "File system", path: root });
		}
	}
	return <Selection {...props} roots={roots} />;
}

function Selection({ api, workspace, machineName, roots, query, version, close, issue }: Props & { roots: Start[] }) {
	const File = useComponent(FilePicker);
	const Folder = useComponent(FolderPicker);
	const narrow = useNarrowViewport();
	const [stage, setStage] = useState<Stage>(() => roots.length ? { kind: "file", root: roots[0] } : { kind: "unavailable" });
	const [mode, setMode] = useState<"once" | "session">("once");
	const [end, setEnd] = useState<MediaEnd>("hour");
	const { run } = useAction(api);
	const heading = useRef<HTMLDivElement>(null);
	const current = useRef<Stage>(stage);
	useLayoutEffect(() => {
		current.current = stage;
		if (stage.kind === "checking" || stage.kind === "folder") heading.current?.focus();
		// A reader may have tabbed to Cancel or Close while the selection was being checked.
		else if (stage.kind !== "file") restoreMediaFocus(heading.current);
		return () => { current.current = { kind: "unavailable" }; };
	}, [stage]);

	async function choose(file: string, folder?: string) {
		if (stage !== current.current) return;
		const checking = { kind: "checking" } as const;
		current.current = checking;
		setStage(checking);
		const result = await run(ctx => api.prepare({ ...query, version, file, folder }, ctx));
		if (current.current !== checking) return;
		if (result.kind !== "done") setStage({ kind: "unavailable" });
		else if (stage.kind === "file" && result.value.covered) issue({ mode: "reuse", reviewId: result.value.reviewId });
		else setStage({ kind: "confirm", review: result.value });
	}

	const { machine, kind } = query;
	const picker = { workspace, machine, frame: "inline", onClose: close } as const;
	const review = stage.kind === "confirm" ? stage.review : undefined;
	const session = mode === "session";
	const title = narrow ? "Review" : stage.kind === "file" ? `Choose ${kind === "image" ? "an image" : "a video"}`
		: stage.kind === "folder" ? "Choose a folder" : "Review media access";
	return (
		<SheetFrame title={title} onClose={close}>
			<div className={styles.review} data-genui-review="">
				<div ref={heading} tabIndex={-1}>
					<strong><bdi>{machineName}</bdi></strong>
					{review && <div>File: <bdi dir="ltr">{review.file}</bdi></div>}
					{review?.folder && <div>Folder: <bdi dir="ltr">{review.folder}</bdi></div>}
				</div>
				{stage.kind === "checking" ? <span role="status">Checking your selection…</span>
					: stage.kind === "unavailable" || !File ? <span role="alert">Selection unavailable. Choose a visible {kind} you can read.</span>
					: <>
						{stage.kind === "file" && <span>Pick {kind === "image" ? "an image" : "a video"}. Files you’ve already allowed open immediately.</span>}
						{stage.kind !== "folder" && <span>
							{(kind === "image" || review?.folder) && "Each image link works once within 60 seconds. "}
							{(kind === "video" || review?.folder) && "Video links can work for up to an hour, even after access ends."}
						</span>}
						{stage.kind === "file" && <>
							{roots.length > 1 && <RowList>
								<PickRow label="Start" value={stage.root.value} options={roots} onPick={value => {
									const root = roots.find(option => option.value === value);
									if (root && current.current === stage) setStage({ kind: "file", root });
								}} />
							</RowList>}
							<File {...picker} key={stage.root.value} start={stage.root.path} onPick={file => void choose(file)} />
						</>}
						{stage.kind === "folder" && Folder && <>
							<span>Choose a folder containing <bdi dir="ltr">{stage.file}</bdi>.</span>
							<Folder {...picker} start={parentPath(stage.file)} onPick={folder => void choose(stage.file, folder)} />
						</>}
					</>}
				{review && <>
					<RowList>
						<PickRow label="Access" value={mode} options={access} onPick={next => {
							setMode(next);
							if (next === "once" && review.folder) void choose(review.file);
						}} />
						<PickRow label="Where" value={review.folder ? "folder" : "file"}
							options={[{ value: "file", label: "This file" }, { value: "folder", label: review.folder ? "This folder" : "Choose a folder…" }]}
							onPick={session && Folder ? scope => {
								if (scope === "folder") setStage({ kind: "folder", file: review.file });
								else if (review.folder) void choose(review.file);
							} : undefined} />
						{session && <PickRow label="Ends" value={end} options={ends} onPick={setEnd} />}
					</RowList>
					{review.folder && <strong>Includes visible images and videos in this folder and its subfolders.</strong>}
					<span>{session
						? "This permission applies only to you in this session. Replacing a file changes future previews. Closing the tab doesn’t end access."
						: "One preview for you. Reloading won’t reopen it."}</span>
				</>}
				<div className={styles.actions}>
					<Button hierarchy="secondary" onClick={close}>Cancel</Button>
					{review && <Button onClick={() => issue(session ? { reviewId: review.reviewId, mode, end } : { reviewId: review.reviewId, mode })}>
						{session ? "Allow for this session" : "Allow once"}
					</Button>}
				</div>
			</div>
		</SheetFrame>
	);
}
