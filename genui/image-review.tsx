import type { Composer } from "@earendil-works/elanor-react";
import { CloseIcon, ExpandMoreIcon, OpenInNewIcon, RedoIcon, UndoIcon, useRegistry } from "@earendil-works/pi-roam/v1/web";
import type { MentionChip } from "@earendil-works/pi-roam/v1/web/mentions";
import { ComposerParts, type AttachReport, type ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { InkSurface } from "./ink-surface.tsx";
import { Action, colors, MarkEditor, Palette, Panel, Tools, type Edit } from "./review-controls.tsx";
import { fit, type Mark, type Tool, type Point } from "./markup.ts";
import { attachCopy, markedFile, type Delivery } from "./marked-copy.ts";
import { sessionOf, uniqueTarget } from "./v2/target.ts";
import s from "./image-review.module.css";

export type Draft = { element: HTMLElement; actions: ReturnType<typeof Composer.useActions<MentionChip>> };
export const ReviewDrafts = createContext<ReadonlyMap<ComposerButtonProps, Draft>>(new Map());

export type Review = {
	source: HTMLCanvasElement;
	origin: HTMLElement;
	frame: string;
	shareable: boolean;
};

type Props = Review & {
	label: string;
	allowed(): Promise<boolean>;
	open?: () => void;
	close(): void;
};
type Overlay = Edit | {kind: "ink" | "zoom"; at: Point} | {kind: "discard"};
const shortcuts: Record<string, Tool> = {v: "pan", n: "note", a: "arrow", b: "box", p: "pen", t: "text"};
const notice = {
	failed: "Couldn’t attach the copy. Your marks are still here.",
	blocked: "The file, access or draft changed. Nothing was uploaded. Reopen the preview.",
	oversize: "The PNG exceeds the 25 MB attachment limit.",
	landed: "Uploaded to this session, but not added to the draft. Retry without uploading again.",
};

export function ImageReview({ source, origin, label, frame, shareable, allowed, open, close }: Props) {
	const drafts = useContext(ReviewDrafts);
	function destination() {
		const target = origin.isConnected && sessionOf(origin);
		const props = target && uniqueTarget(drafts.keys(), target);
		const draft = props && drafts.get(props);
		if (!draft || !draft.element.isConnected || draft.element.closest("[inert]")) return;
		const first = draft.actions.getValue()[0];
		if (typeof first === "string" && /^\s*@btw(?:\s|$)/i.test(first)) return;
		return { ...draft, where: props.where };
	}
	const [bound] = useState(() => shareable ? destination() : undefined);
	function sameDraft() {
		const now = destination();
		return !!bound && now?.actions === bound.actions && now.element === bound.element &&
			now.where.session === bound.where.session && now.where.conversation === bound.where.conversation;
	}
	const parts = useRegistry(ComposerParts);
	const part = Array.from(parts?.values() ?? []).find(p => p.plugin === "files" && p.value.slot === "attach" && p.value.part === "pi.files.attach")?.value;
	const Attacher = part?.slot === "attach" ? part.component : undefined;
	const [report, setReport] = useState<AttachReport>({ kind: "loading" });
	const upload = Attacher && report.kind === "attach" ? report.attach : undefined;
	const live = useRef(upload);
	useLayoutEffect(() => { live.current = upload; }, [upload]);
	const dialog = useRef<HTMLDialogElement>(null);
	const pending = useRef<AbortController | null>(null);
	const [view, onView] = useState(fit);
	const [tool, select] = useState<Tool>("note");
	const [color, setColor] = useState(colors.amber);
	const [overlay, show] = useState<Overlay | null>(null);
	const [steps, setSteps] = useState<Mark[][]>([[]]);
	const [cursor, seek] = useState(0);
	const marks = steps[cursor];
	const [status, setStatus] = useState<Delivery | { kind: "busy" | "idle" }>({ kind: "idle" });
	const busy = status.kind === "busy";
	const locked = busy || status.kind === "landed";
	const enabled = !!bound && !!upload;
	const unavailable = !bound || !Attacher || report.kind === "none";
	function zoom(factor: number) {
		onView({ ...fit, zoom: Math.max(1, Math.min(8, view.zoom * factor)) });
		show(null);
	}
	function commit(next: Mark[]) {
		const history = [...steps.slice(Math.max(0, cursor - 79), cursor + 1), next];
		setSteps(history);
		seek(history.length - 1);
		show(null);
		setStatus({kind: "idle"});
	}
	function replace(index: number, mark: Mark) {
		commit(marks.with(index, mark));
	}
	function add(mark: Mark) {
		commit([...marks, mark]);
	}
	function popup(kind: "ink" | "zoom") {
		const rect = dialog.current!.querySelector(`[data-review-action="${kind}"]`)!.getBoundingClientRect();
		show({kind, at:{x: rect.left + rect.width / 2, y: rect.bottom}});
	}
	useLayoutEffect(() => {
		const el = dialog.current!;
		el.showModal();
		return () => {
			pending.current?.abort();
			el.close();
			if (origin.isConnected) origin.focus({ preventScroll: true });
		};
	}, [origin]);

	function dismiss() {
		if (busy) return;
		if (overlay) show(null);
		else if (marks.length) show({kind: "discard"});
		else close();
	}
	async function attach() {
		if (pending.current || !bound || !upload || !marks.length) return;
		const controller = pending.current = new AbortController();
		setStatus({ kind: "busy" });
		const result = await attachCopy({
			current: () => live.current === upload && sameDraft(),
			allowed,
			encode: () => markedFile(source, marks, `marked-frame-${frame}s.png`),
			upload: upload.upload,
			append: chip => bound.actions.insert(chip, { at: "end", space: true }),
			signal: controller.signal,
		}, status.kind === "landed" ? status.chip : undefined);
		if (controller.signal.aborted) return;
		pending.current = null;
		if (result.kind === "added") {
			close();
			requestAnimationFrame(() => {
				if (sameDraft()) bound.actions.focus({ at: "end" });
			});
		} else setStatus(result);
	}

	const undo = () => seek(n => Math.max(0, n - 1));
	const redo = () => seek(n => Math.min(steps.length - 1, n + 1));
	const attachLabel = busy ? "Attaching…" : status.kind === "landed" ? "Add to draft" : "Attach copy";
	const message = status.kind !== "busy" && status.kind !== "added" && status.kind !== "idle" ? notice[status.kind] :
		unavailable && shareable ? "Mark up needs a main draft with attachment access." : null;

	return createPortal(
		<dialog ref={dialog} data-genui-review="" aria-label={label} className={s.review}
			onCancel={e => { e.preventDefault(); dismiss(); }}
			onKeyDown={e => {
				e.stopPropagation();
				if (e.nativeEvent.isComposing) return;
				if (e.key === "Escape") {
					e.preventDefault();
					dismiss();
					return;
				}
				if (locked || overlay || !enabled || e.altKey) return;
				const key = e.key.toLowerCase();
				if (e.ctrlKey || e.metaKey) {
					if (key !== "z") return;
					e.preventDefault();
					if (e.shiftKey) redo(); else undo();
				} else if (shortcuts[key]) {
					e.preventDefault();
					select(shortcuts[key]);
				}
			}}>
			{bound && Attacher && <Attacher where={bound.where} report={setReport} />}
			<div inert={!!overlay} className={s.shell}>
				<div className={s.left}>
					<Action id="close" title="Close preview" disabled={busy} run={dismiss}><CloseIcon /></Action>
					{enabled && <>
						<i className={s.divider} />
						<Action id="undo" title="Undo" disabled={locked || !cursor} run={undo}><UndoIcon /></Action>
						<Action id="redo" title="Redo" disabled={locked || cursor === steps.length - 1} run={redo}><RedoIcon /></Action>
					</>}
					<span className={s.size}>{frame}s</span>
					<Action id="zoom" title="Zoom and file options" run={() => popup("zoom")}>
						<span>{view.zoom === 1 ? "Fit" : Math.round(view.zoom * 100) + "%"}</span><ExpandMoreIcon />
					</Action>
				</div>
				{enabled && <div inert={locked} className={s.center}>
					<Tools tool={tool} select={select} color={color} palette={() => popup("ink")} />
				</div>}
				{enabled && <div className={s.right}>
					<small>Uploads to this chat without sending</small>
					<Action id="attach" title={attachLabel} disabled={busy || !marks.length} run={attach} primary>
						<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
							<path d="M7 8v9a5 5 0 0 0 10 0V6a3 3 0 0 0-6 0v10a1 1 0 0 0 2 0V8" />
						</svg>{attachLabel}
					</Action>
				</div>}
				<div className={s.stage}>
					<InkSurface {...{ source, label, view, onView, marks, color, add, replace }} tool={enabled ? tool : "pan"}
						disabled={locked || !!overlay} edit={(index, mark, at) => show({kind: "edit", index, mark, at})} />
					{message && <div className={s.status} role="status">{message}</div>}
				</div>
			</div>
			{overlay && <Panel at={"at" in overlay ? overlay.at : undefined} cancel={() => show(null)}>
				{overlay.kind === "edit" && <MarkEditor size={source} edit={overlay} cancel={() => show(null)}
					save={mark => overlay.index === null ? add(mark) : replace(overlay.index, mark)}
					remove={() => commit(marks.filter((_, i) => i !== overlay.index))} />}
				{overlay.kind === "ink" && <Palette color={color} choose={value => { setColor(value); show(null); }} />}
				{overlay.kind === "zoom" && <>
					<div className={s.row}>
						<Action id="out" title="Zoom out" disabled={view.zoom <= 1} run={() => zoom(.5)}>−</Action>
						<Action id="fit" title="Fit image" run={() => zoom(0)}>Fit</Action>
						<Action id="in" title="Zoom in" disabled={view.zoom >= 8} run={() => zoom(2)}>+</Action>
					</div>
					{open && <button data-open-file="" disabled={busy || !!marks.length} onClick={() => { close(); open(); }}>
						<OpenInNewIcon />Open in file viewer
					</button>}
				</>}
				{overlay.kind === "discard" && <>
					<span role="alert">{status.kind === "landed" ? "Leave the uploaded copy outside your draft?" : "Discard your marks?"}</span>
					<div className={s.row}>
						<button data-review-action="stay" onClick={() => show(null)}>{status.kind === "landed" ? "Go back" : "Keep editing"}</button>
						<button data-review-action="discard" onClick={close}>{status.kind === "landed" ? "Leave" : "Discard"}</button>
					</div>
				</>}
			</Panel>}
		</dialog>, document.body,
	);
}
