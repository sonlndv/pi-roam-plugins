import { AddIcon, ArrowUpwardIcon, ChatBubbleIcon, CheckIcon, CloseIcon, DeleteIcon, EditIcon, TitleIcon } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { resizeMark, type Mark, type Point, type Size, type Tool } from "./markup.ts";
import s from "./image-review.module.css";

export const colors = {
	amber: "#ffc354", red: "#ff512d", mint: "#62ecc6", blue: "#77bcff", white: "#ffffff",
};

export function Action({ id, title, run, children, pressed, disabled, primary }: {
	id: string;
	title: string;
	run: () => void;
	children: ReactNode;
	pressed?: boolean;
	disabled?: boolean;
	primary?: boolean;
}) {
	return <button type="button" data-review-action={id} title={title} aria-label={title}
		aria-pressed={pressed} className={primary ? s.primary : undefined} disabled={disabled} onClick={run}>
		{children}
	</button>;
}

const tools: [Tool, string, ReactNode][] = [
	["pan", "Select and pan (V)", <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M5 3v17l5-5 4 7 3-2-4-7h7z" /></svg>],
	["note", "Note (N)", <ChatBubbleIcon />],
	["arrow", "Arrow (A)", <span className={s.arrow}><ArrowUpwardIcon /></span>],
	["box", "Box (B)", <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="4" width="16" height="16" rx="1.4" /></svg>],
	["pen", "Pen (P)", <EditIcon />],
	["text", "Text (T)", <TitleIcon />],
];

export function Tools({ tool, select, color, palette }: {
	tool: Tool;
	select(tool: Tool): void;
	color: string;
	palette(): void;
}) {
	return <div role="group" aria-label="Annotation tools" className={s.tools}>
		{tools.map(([id, title, icon]) =>
			<Action key={id} id={id} title={title} pressed={id === tool} run={() => select(id)}>{icon}</Action>
		)}
		<i className={s.divider} />
		<Action id="ink" title="Ink color" run={palette}><span className={s.swatch} style={{backgroundColor: color}} /></Action>
	</div>;
}

export function Palette({color, choose}: {color: string; choose(color: string): void}) {
	return <div className={s.row} role="group" aria-label="Ink color">
		{Object.entries(colors).map(([key, value]) =>
			<Action key={key} id={key} title={key[0].toUpperCase() + key.slice(1)} pressed={color === value} run={() => choose(value)}>
				<span className={s.swatch} style={{backgroundColor: value}} />
			</Action>
		)}
	</div>;
}

export function Panel({ children, at, cancel }: { children: ReactNode; at?: Point; cancel(): void }) {
	const box = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const el = box.current!;
		const before = document.activeElement;
		function place() {
			const viewport = window.visualViewport;
			const top = viewport?.offsetTop ?? 0, height = viewport?.height ?? innerHeight;
			const {width, height: h} = el.getBoundingClientRect();
			const bottom = top + height - h - 10;
			const x = at?.x ?? innerWidth / 2;
			const y = at ? (at.y + h + 24 < top + height ? at.y + 16 : at.y - h - 16) : top + (height - h) / 2;
			el.style.left = Math.max(8, Math.min(innerWidth - width - 8, x - width / 2)) + "px";
			el.style.top = Math.max(top + 8, Math.min(bottom, innerWidth < 640 ? bottom : y)) + "px";
		}
		place();
		const field = el.querySelector("input");
		(field ?? el.querySelector<HTMLElement>("button:not(:disabled)"))?.focus({preventScroll: true});
		field?.select();
		const observer = new ResizeObserver(place);
		observer.observe(el);
		window.visualViewport?.addEventListener("resize", place);
		window.visualViewport?.addEventListener("scroll", place);
		return () => {
			observer.disconnect();
			window.visualViewport?.removeEventListener("resize", place);
			window.visualViewport?.removeEventListener("scroll", place);
			if (before instanceof HTMLElement && before.isConnected) before.focus({preventScroll: true});
		};
	}, [at]);
	return <div className={s.shade} onPointerDown={e => { if (e.target === e.currentTarget) { e.preventDefault(); cancel(); } }}>
		<div ref={box} className={s.panel}>{children}</div>
	</div>;
}

export type Edit = { kind: "edit"; index: number | null; mark: Mark; at: Point };

export function MarkEditor({ edit, size, save, cancel, remove }: {
	size: Size;
	edit: Edit;
	save(mark: Mark): void;
	cancel(): void;
	remove(): void;
}) {
	const [draft, set] = useState(edit.mark);
	const label = "text" in draft ? draft.text : undefined;
	const larger = resizeMark(draft, Math.min(2, draft.scale + .25), size);
	const smaller = resizeMark(draft, Math.max(.5, draft.scale - .25), size);
	return <form className={s.editor} onSubmit={e => {
		e.preventDefault();
		if ("text" in draft && !draft.text.trim()) return;
		save(draft);
	}}>
		{label !== undefined && <input aria-label={draft.kind === "note" ? "Note" : "Text"} maxLength={140}
			value={label} placeholder={draft.kind === "note" ? "Write a note" : "Add text"}
			onChange={e => { if ("text" in draft) set({...draft, text: e.target.value}); }} />}
		<Palette color={draft.color} choose={color => set({...draft, color})} />
		<div className={s.row}>
			<Action id="cancel" title="Cancel" run={cancel}><CloseIcon /></Action>
			{edit.index !== null && <Action id="delete" title="Delete mark" run={remove}><DeleteIcon /></Action>}
			<Action id="smaller" title="Smaller" disabled={smaller.scale >= draft.scale} run={() => set(smaller)}>−</Action>
			<Action id="larger" title="Larger" disabled={larger.scale <= draft.scale} run={() => set(larger)}><AddIcon /></Action>
			<button type="submit" className={s.primary} data-review-action="done" disabled={label !== undefined && !label.trim()}>
				<CheckIcon />Done
			</button>
		</div>
	</form>;
}
