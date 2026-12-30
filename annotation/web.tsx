import { Composer } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { createPortal, ReplyIcon, useMe } from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { type ChipProps, type MentionChip, mentionType } from "@earendil-works/pi-roam/v1/web/mentions";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useLayoutEffect, useRef, useState } from "react";
import { type Citation, citation, type Link, short, sideLink } from "./citation.ts";
import type { Summary } from "./contract.ts";
import { useLibrary } from "./conversation/client.ts";
import { self } from "./plugin.ts";
import { sourceRange, useColumn, useMark, useSelection } from "./selection.ts";
import { Side, type Thread } from "./side.tsx";
import s from "./style.module.css";

const messages = self.messages({
	en: { citation: "Citation", side: "Side chat" },
	de: { citation: "Zitat", side: "Nebenchat" },
});
const action = "son:annotation";
type Activate = { chipId: string; source: Citation; edit: boolean };
function QuoteIcon() {
	return (
		<svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
			<path d="M2 9q0-5 5-6v2Q4 6 4 8h3v5H2zm7 0q0-5 5-6v2q-3 1-3 3h3v5H9z" />
		</svg>
	);
}
const openLink = "son:open-side";
function Bubble() {
	return (
		<svg
			width="16"
			height="16"
			viewBox="0 0 18 18"
			fill="none"
			stroke="currentColor"
			strokeWidth="1.4"
			aria-hidden="true"
		>
			<path d="M3 3h12v9H8l-4 3v-3H3zM6 6h6M6 9h4" />
		</svg>
	);
}
function LinkChip({ subject, label }: ChipProps<Link>) {
	return (
		<span className={s.chip} data-side-link="">
			<button
				type="button"
				title={label}
				className={s.label}
				onClick={(e) =>
					e.currentTarget.dispatchEvent(new CustomEvent(openLink, { bubbles: true, detail: subject }))
				}
			>
				<Bubble />
				<span>{label}</span>
			</button>
		</span>
	);
}
function Chip({ subject, label, place }: ChipProps<Citation>) {
	function activate(button: HTMLElement, edit: boolean) {
		const host = button.closest<HTMLElement>("[data-chip-id]");
		const chipId = host?.dataset.chipId;
		if (chipId)
			button.dispatchEvent(
				new CustomEvent<Activate>(action, { bubbles: true, detail: { chipId, source: subject, edit } }),
			);
	}
	if (place === "transcript")
		return (
			<span className={s.chip} title={subject.quote}>
				<QuoteIcon />
				{label}
			</span>
		);
	return (
		<span className={s.chip} data-citation="" data-label={label} title={subject.quote}>
			<button type="button" className={s.label} onClick={(e) => activate(e.currentTarget, false)}>
				<QuoteIcon />
				<span>{label}</span>
			</button>
			<button
				type="button"
				onPointerDownCapture={(e) => {
					e.stopPropagation();
					e.preventDefault();
				}}
				onClickCapture={(e) => {
					e.stopPropagation();
					activate(e.currentTarget, true);
				}}
				aria-label={`Edit ${label}`}
			>
				<svg
					width="13"
					height="13"
					viewBox="0 0 16 16"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
					aria-hidden="true"
				>
					<path d="m2 11 9-9 3 3-9 9H2zM9 4l3 3" />
				</svg>
			</button>
		</span>
	);
}
function makeChip(source: Citation, id: string): MentionChip {
	return { kind: "mention", id, type: citation.name, subject: source, label: source.note || short(source.quote) };
}
type Editing = { source: Citation; id: string; fresh: boolean; rect: DOMRect };
function position(rect: DOMRect, width: number, height: number) {
	const top = rect.top - height - 8;
	return {
		left: Math.max(8, Math.min(innerWidth - width - 8, rect.left)),
		top: Math.max(8, top > 8 ? top : Math.min(innerHeight - height - 8, rect.bottom + 8)),
	};
}
function Editor({ edit, finish }: { edit: Editing; finish: (note: string | null, send?: boolean) => void }) {
	const input = useRef<HTMLTextAreaElement>(null);
	useLayoutEffect(() => {
		const node = input.current;
		if (!node) return;
		node.focus({ preventScroll: true });
		node.setSelectionRange(node.value.length, node.value.length);
	}, []);
	return (
		<div
			role="dialog"
			onMouseDown={(e) => e.stopPropagation()}
			aria-label="Cite passage"
			onPaste={(e) => e.stopPropagation()}
			className={`${s.popup} ${s.editor}`}
			style={position(edit.rect, 356, 130)}
		>
			<textarea
				data-note=""
				aria-label="Optional comment"
				ref={input}
				rows={2}
				placeholder="Add a comment (optional)"
				maxLength={2000}
				defaultValue={edit.source.note}
				onKeyDown={(e) => {
					e.stopPropagation();
					if (e.nativeEvent.isComposing || e.keyCode === 229) return;
					if (e.key === "Escape") {
						e.preventDefault();
						finish(null);
					}
					if (e.key === "Enter" && !e.shiftKey) {
						e.preventDefault();
						if (!e.repeat) finish(e.currentTarget.value, e.metaKey || e.ctrlKey);
					}
				}}
			/>
			<div className={s.row}>
				<button type="button" onClick={() => finish(null)}>
					Cancel
				</button>
				<button type="button" onClick={() => finish(input.current?.value ?? "")}>
					Save <kbd>↵</kbd>
				</button>
				<button
					type="button"
					className={s.primary}
					title="Send the whole main draft"
					onClick={() => finish(input.current?.value ?? "", true)}
				>
					Send <kbd>⌘ ↵</kbd>
				</button>
			</div>
		</div>
	);
}
function Bridge({ where }: ComposerButtonProps) {
	const historyButton = useRef<HTMLButtonElement>(null);
	const visible = usePaneShown();
	const column = useColumn(historyButton, String(where.conversation), visible);
	const actions = Composer.useActions<MentionChip>();
	const [edit, setEdit] = useState<Editing | null>(null);
	const [mark, setMark] = useState<Range | null>(null);
	const [threads, setThreads] = useState<Thread[]>([]);
	const [active, setActive] = useState("");
	const library = useLibrary(where);
	const [items, setItems] = useState<Summary[] | null>(null);
	const [problem, setProblem] = useState("");
	const menu = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		if (items?.length) menu.current?.querySelector("button")?.focus({ preventScroll: true });
	}, [items]);
	const request = useRef(0);
	async function list() {
		const ticket = ++request.current;
		setProblem("");
		if (items) {
			setItems(null);
			return;
		}
		try {
			const result = await library({ kind: "list" });
			if (request.current === ticket && result.kind === "list") setItems(result.items);
		} catch {
			if (request.current === ticket) setProblem("Could not load side chats.");
		}
	}
	async function reopen(id: string) {
		const ticket = ++request.current;
		setItems(null);
		setProblem("");
		if (threads.some((t) => t.id === id)) {
			if (active === id) column?.querySelector<HTMLTextAreaElement>("[data-side] textarea")?.focus();
			setActive(id);
			return;
		}
		try {
			const result = await library({ kind: "read", id });
			if (request.current !== ticket) return;
			if (result.kind !== "read" || !result.turns.length) throw Error();
			setThreads((old) => [
				...old,
				{ id, parent: where, title: short(result.turns[0].question), turns: result.turns },
			]);
			setActive(id);
		} catch {
			if (request.current === ticket) setProblem("Side chat unavailable. It may have been deleted.");
		}
	}
	useLayoutEffect(() => {
		if (!column || !visible) return;
		const open = (e: Event) => {
			const link = (e as CustomEvent<Link>).detail;
			if (link.session === where.session && link.conversation === where.conversation) void reopen(link.id);
			else setProblem("Side chat belongs to a different conversation.");
		};
		column.addEventListener(openLink, open);
		return () => column.removeEventListener(openLink, open);
	});
	useLayoutEffect(() => {
		if (!items && !problem) return;
		const dismiss = (e: Event) => {
			if (e.target instanceof Element && e.target.closest("[data-history]")) return;
			setItems(null);
			setProblem("");
		};
		const onEscape = (e: KeyboardEvent) => {
			if (e.key === "Escape") {
				setItems(null);
				setProblem("");
				historyButton.current?.focus();
			}
		};
		document.addEventListener("pointerdown", dismiss);
		document.addEventListener("keydown", onEscape);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			document.removeEventListener("keydown", onEscape);
		};
	}, [items, problem]);
	function close(thread: Thread) {
		++request.current;
		const rest = threads.filter((t) => t.id !== thread.id);
		setThreads(rest);
		setActive(rest.at(-1)?.id ?? "");
		if (!rest.length) actions.focus({ at: "caret" });
	}
	function attach(thread: Thread, through: string | null, title: string) {
		const { session, conversation } = where;
		if (!session || !conversation) return false;
		let start = 0;
		const chip: MentionChip = {
			kind: "mention",
			id: crypto.randomUUID(),
			label: title,
			type: sideLink.name,
			subject: { session, conversation, id: thread.id, through },
		};
		for (const part of actions.getValue()) {
			if (typeof part !== "string" && part.type === sideLink.name) {
				const link = part.subject as Link;
				if (link.id === thread.id && link.session === session && link.conversation === conversation) {
					if (link.through === through) return true;
					return actions.insert(through ? [{ ...chip, id: part.id }] : [], { at: { start, end: start + 1 } });
				}
			}
			start += typeof part === "string" ? part.length : 1;
		}
		return through !== null && actions.insert(chip, { at: "end" });
	}
	const [missing, setMissing] = useState(false);
	const [selection, dismiss] = useSelection(column, visible && !edit, where);
	useMark(visible ? mark : null);
	useLayoutEffect(() => {
		const main = column?.querySelector(":scope > :not([data-side]) [data-composer]");
		if (!main || !column) return;
		const activate = (event: Event) => {
			if (edit) return;
			const { source, chipId, edit: editing } = (event as CustomEvent<Activate>).detail;
			const r = sourceRange(column, source, where);
			setMark(r);
			setMissing(!r);
			if (editing)
				setEdit({ source, id: chipId, fresh: false, rect: (event.target as HTMLElement).getBoundingClientRect() });
			else if (r) {
				const rect = r.getBoundingClientRect();
				const box = column.getBoundingClientRect();
				if (rect.top < box.top || rect.bottom > main.getBoundingClientRect().top) {
					const scroller = r.startContainer.parentElement?.closest("[data-transcript-scroller]");
					if (scroller && scroller.scrollHeight > scroller.clientHeight)
						scroller.scrollBy({ top: rect.top - box.top - 60 });
					else r.startContainer.parentElement?.scrollIntoView({ block: "center" });
				}
			}
		};
		main.addEventListener(action, activate);
		return () => main.removeEventListener(action, activate);
	}, [column, where, edit]);
	useLayoutEffect(() => {
		if (selection) {
			setMark(null);
			setMissing(false);
		}
	}, [selection]);
	useLayoutEffect(() => {
		if (!mark || edit || !column) return;
		const clear = () => setMark(null);
		const dismissHighlight = (event: KeyboardEvent) => {
			if (event.key === "Escape") clear();
		};
		column.addEventListener("pointerdown", clear);
		document.addEventListener("keydown", dismissHighlight);
		return () => {
			column.removeEventListener("pointerdown", clear);
			document.removeEventListener("keydown", dismissHighlight);
		};
	}, [mark, edit, column]);
	function begin() {
		if (!selection) return;
		const id = crypto.randomUUID();
		const { source, range, rect } = selection;
		if (!actions.insert(makeChip(source, id), { at: "end" })) return;
		setEdit({ source, rect, id, fresh: true });
		setMark(range);
		dismiss();
	}
	function finish(note: string | null, send = false) {
		if (!edit) return;
		setEdit(null);
		setMark(null);
		if (note === null && !edit.fresh) {
			actions.focus({ at: "caret" });
			return;
		}
		// Chip offsets count as one. Never restore a stale snapshot over intervening typing or attachments.
		let start = 0;
		for (const item of actions.getValue()) {
			if (typeof item !== "string" && item.id === edit.id && item.type === citation.name) {
				const replacement = note === null ? [] : [makeChip({ ...edit.source, note: note.trim() }, edit.id)];
				actions.insert(replacement, { at: { start, end: start + 1 } });
				actions.focus({ at: "caret" });
				if (send) {
					const draft = actions.getValue();
					// Wait for the controlled composer to commit, and never submit intervening edits.
					requestAnimationFrame(() => {
						if (
							historyButton.current?.isConnected &&
							actions.getValue() === draft &&
							draft.some(
								(c) =>
									typeof c !== "string" &&
									c.id === edit.id &&
									c.type === citation.name &&
									c.label === replacement[0]?.label,
							)
						)
							actions.submit();
					});
				}
				return;
			}
			start += typeof item === "string" ? item.length : 1;
		}
	}
	return (
		<>
			<button
				ref={historyButton}
				type="button"
				data-history=""
				className={s.historyButton}
				aria-label="Side chats"
				title="Side chats"
				aria-expanded={!!items}
				onClick={() => void list()}
			>
				<Bubble />
			</button>
			{(items || problem) &&
				historyButton.current &&
				createPortal(
					<section
						data-history=""
						ref={menu}
						aria-label="Saved side chats"
						className={`${s.popup} ${s.history}`}
						style={position(
							historyButton.current.getBoundingClientRect(),
							274,
							Math.min(300, 52 + (items?.length ?? 0) * 55),
						)}
					>
						<strong>Side chats</strong>
						{problem && <span role="alert">{problem}</span>}
						{items?.length === 0 && <span>No saved chats yet.</span>}
						{items?.map((t) => (
							<button key={t.id} data-thread={t.id} type="button" onClick={() => void reopen(t.id)}>
								<span className={s.preview}>
									{t.title}
									<small>{t.preview}</small>
								</span>
								<small title={new Date(t.updated).toLocaleString()}>
									{new Date(t.updated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
								</small>
							</button>
						))}
					</section>,
					document.body,
				)}
			{visible &&
				selection &&
				!edit &&
				createPortal(
					<div className={s.popup} style={position(selection.rect, 239, 38)}>
						<button type="button" data-cite-action="" onMouseDown={(e) => e.preventDefault()} onClick={begin}>
							<QuoteIcon />
							Cite
						</button>
						<button
							type="button"
							data-ask-side=""
							onMouseDown={(e) => e.preventDefault()}
							onClick={() => {
								const id = crypto.randomUUID();
								++request.current;
								setThreads((current) => [
									...current,
									{ id, quote: selection.source.quote, parent: where, title: "Side chat", turns: [] },
								]);
								setActive(id);
								dismiss();
							}}
						>
							Ask in side chat
						</button>
					</div>,
					document.body,
				)}
			{visible && edit && createPortal(<Editor edit={edit} finish={finish} />, document.body)}
			{missing && <output>Source unavailable in this view.</output>}
			{column &&
				threads.length > 0 &&
				createPortal(
					threads.map((thread) => (
						<Side
							key={thread.id}
							column={column}
							thread={thread}
							active={thread.id === active}
							tabs={threads}
							switchTo={setActive}
							close={() => close(thread)}
							deleted={() => {
								attach(thread, null, thread.title);
								close(thread);
							}}
							rename={(title) => setThreads((old) => old.map((t) => (t.id === thread.id ? { ...t, title } : t)))}
							add={(through, title) => {
								const ok = attach(thread, through, title);
								if (ok && column.clientWidth < 710) close(thread);
								return ok;
							}}
						/>
					)),
					column,
				)}
		</>
	);
}
function Entry(props: ComposerButtonProps) {
	const me = useMe();
	const { session, conversation } = props.where;
	return me?.kind === "person" && session && conversation ? (
		<Bridge {...props} key={`${me.person}/${session}/${conversation}`} />
	) : null;
}
export default defineFacet((_host, facet) => {
	facet.contribute(Translations, messages.translations);
	mentionType(facet, citation, { title: messages.message("citation"), icon: ReplyIcon, chip: Chip });
	mentionType(facet, sideLink, { title: messages.message("side"), icon: ReplyIcon, chip: LinkChip });
	composerPart(facet, { slot: "controls", part: self.id("selection"), component: Entry });
});
