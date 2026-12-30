import { imageLinks, Markdown } from "@earendil-works/elanor-markdown/react";
import type { MentionWhere } from "@earendil-works/pi-roam/v1/mentions";
import { ArrowUpwardIcon, CloseIcon, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { short } from "./citation.ts";
import type { Turn } from "./contract.ts";
import { useAsk, useLibrary } from "./conversation/client.ts";
import { useSnapshot } from "./conversation/snapshot.ts";
import s from "./style.module.css";

type Run = { phase: "idle" } | { phase: "reading" | "asking"; turn: Turn };
const info = ["info"] as const;
const Reply = memo(function Reply({ value, writing }: { value: string; writing: boolean }) {
	return (
		<div className={s.reply}>
			<Markdown text={value} writing={writing} breaks components={imageLinks} />
		</div>
	);
});
function ExchangeView({ turn, writing = false }: { turn: Turn; writing?: boolean }) {
	return (
		<>
			<div className={s.question}>
				{turn.quote && <blockquote>{turn.quote}</blockquote>}
				{turn.question}
			</div>
			{turn.answer && <Reply value={turn.answer} writing={writing} />}
			{!writing && !turn.answer && <small>Incomplete reply</small>}
		</>
	);
}
export type Thread = { id: string; parent: MentionWhere; quote?: string; title: string; turns: Turn[] };
export function Side({
	column,
	thread,
	active,
	tabs,
	switchTo,
	close,
	add,
	rename,
	deleted,
}: {
	column: HTMLElement;
	thread: Thread;
	active: boolean;
	tabs: Thread[];
	switchTo: (id: string) => void;
	close: () => void;
	add: (through: string, title: string) => boolean;
	rename: (title: string) => void;
	deleted: () => void;
}) {
	const where = thread.parent;
	const session = useWorkspace(where.session, info);
	const parent = session.kind === "ready" ? session.held.data.info.name : where.session;
	const read = useSnapshot(where);
	const ask = useAsk();
	const [draft, setDraft] = useState("");
	const [quote, setQuote] = useState<string | undefined>(thread.quote);
	const [selected, select] = useState(false);
	const [history, setHistory] = useState(thread.turns);
	const library = useLibrary(where);
	const [confirm, setConfirm] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [notice, setNotice] = useState("");
	const [run, setRun] = useState<Run>({ phase: "idle" });
	const [error, setError] = useState("");
	const controller = useRef<AbortController | null>(null);
	const hasContext = useRef(false);
	const input = useRef<HTMLTextAreaElement>(null);
	const log = useRef<HTMLDivElement>(null);
	const atEnd = useRef(true);
	const busy = run.phase !== "idle" || deleting;
	useLayoutEffect(() => {
		if (!active) return;
		column.classList.add(s.split);
		const resize = () => column.classList.toggle(s.narrow, column.clientWidth < 710);
		const observer = new ResizeObserver(resize);
		observer.observe(column);
		resize();
		input.current?.focus({ preventScroll: true });
		return () => {
			observer.disconnect();
			column.classList.remove(s.split, s.narrow);
		};
	}, [column, active]);
	useLayoutEffect(() => () => controller.current?.abort(), []);
	useLayoutEffect(() => {
		if (active && atEnd.current && log.current) log.current.scrollTop = log.current.scrollHeight;
	});
	async function send() {
		if (controller.current || deleting || !draft.trim()) return;
		const turn: Turn = { id: crypto.randomUUID(), question: draft, ...(quote ? { quote } : {}) };
		const current = new AbortController();
		controller.current = current;
		const { signal } = current;
		setError("");
		setNotice("");
		setConfirm(false);
		setQuote(undefined);
		setDraft("");
		select(false);
		if (!history.length) rename(short(turn.question));
		setRun({ phase: "reading", turn });
		atEnd.current = true;
		let answer = "";
		try {
			const context = await read(where, signal);
			signal.throwIfAborted();
			hasContext.current = !!context;
			setRun({ phase: "asking", turn });
			await ask(where, { id: thread.id, expected: history.length, turn, parent: context }, signal, (text) => {
				if (signal.aborted) return;
				answer = text;
				setRun({ phase: "asking", turn: { ...turn, answer } });
			});
			signal.throwIfAborted();
			setHistory((old) => [...old, { ...turn, answer }]);
		} catch (reason) {
			let message = signal.aborted ? "Stopped" : reason instanceof Error ? reason.message : "Side chat unavailable.";
			try {
				const saved = await library({ kind: "read", id: thread.id });
				if (saved.kind === "read" && saved.turns.length) {
					setHistory(saved.turns);
					rename(short(saved.turns[0].question));
				}
			} catch {
				message = "Could not refresh history. Reopen the chat.";
			}
			setDraft((v) => [turn.question, v].filter(Boolean).join("\n"));
			setQuote(turn.quote);
			setError(message);
		} finally {
			controller.current = null;
			setRun({ phase: "idle" });
		}
	}
	function remove() {
		setQuote(undefined);
		select(false);
		input.current?.focus();
	}
	const boundary = history.findLast((t) => t.answer);
	const transfer = () => {
		if (boundary) setNotice(add(boundary.id, thread.title) ? "Linked in main draft" : "Could not add to draft");
	};
	async function erase() {
		setDeleting(true);
		try {
			const result = await library({ kind: "remove", id: thread.id, expected: history.length });
			if (result.kind === "remove" && result.status === "deleted") deleted();
			else setError("Chat changed. Reopen before deleting.");
		} catch {
			setError("Could not delete this chat.");
		} finally {
			setDeleting(false);
			setConfirm(false);
		}
	}
	return (
		<aside
			data-side={active ? "" : undefined}
			hidden={!active}
			aria-label="Side chat"
			className={s.panel}
			onMouseDown={(e) => e.stopPropagation()}
			onKeyDown={(e) => e.stopPropagation()}
			onPaste={(e) => e.stopPropagation()}
		>
			<header>
				{tabs.length === 1 ? (
					<strong title={thread.title}>{thread.title}</strong>
				) : (
					<select aria-label="Switch side chat" value={thread.id} onChange={(e) => switchTo(e.target.value)}>
						{tabs.map((tab, i) => (
							<option key={tab.id} value={tab.id}>
								{i + 1}. {tab.title}
							</option>
						))}
					</select>
				)}
				<button
					type="button"
					data-add=""
					disabled={!boundary || busy}
					onClick={transfer}
					title="Link completed replies in the main draft. Add again to include later replies."
				>
					Add to chat
				</button>
				{history.length > 0 && (
					<button
						type="button"
						aria-label="Delete side chat"
						title="Delete side chat"
						disabled={busy}
						onClick={() => setConfirm(true)}
					>
						<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true">
							<path d="M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M9 8v6m2-6v6" />
						</svg>
					</button>
				)}
				<button type="button" aria-label="Close side chat" onClick={close}>
					<CloseIcon />
				</button>
			</header>
			{confirm && (
				<div className={s.confirm} role="alert">
					Delete this chat and break its links? Sent messages stay.
					<button type="button" disabled={busy} onClick={() => setConfirm(false)}>
						Cancel
					</button>
					<button type="button" disabled={busy} onClick={() => void erase()}>
						Delete
					</button>
				</div>
			)}
			{notice && <output className={s.context}>{notice}</output>}
			<div className={s.context} title={String(parent)}>
				Context from <strong>{parent}</strong>
			</div>
			<div
				className={s.log}
				role="log"
				ref={log}
				onScroll={(event) => {
					const el = event.currentTarget;
					atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
				}}
			>
				{history.map((turn) => (
					<ExchangeView key={turn.id} turn={turn} />
				))}
				{run.phase !== "idle" && (
					<>
						<ExchangeView turn={run.turn} writing />
						<output>
							{run.phase === "reading"
								? `Reading ${parent}…`
								: run.turn.answer
									? "Answering…"
									: hasContext.current
										? `Read ${parent} · Waiting for reply…`
										: "Waiting for reply…"}
						</output>
					</>
				)}
				{error && <p role="alert">{error}</p>}
			</div>
			<div className={s.draft}>
				{quote && (
					<div className={s.quote}>
						<button
							type="button"
							data-side-quote=""
							aria-pressed={selected}
							title={quote}
							onClick={(e) => {
								select(true);
								e.currentTarget.focus();
							}}
							onKeyDown={(e) => {
								if (e.key === "Backspace" || e.key === "Delete") {
									e.preventDefault();
									remove();
								}
							}}
						>
							❝ <span>{short(quote)}</span>
						</button>
						<button type="button" aria-label="Remove quote" onClick={remove}>
							<CloseIcon />
						</button>
					</div>
				)}
				<textarea
					aria-label="Side chat question"
					ref={input}
					rows={2}
					value={draft}
					placeholder="Ask a side question…"
					onChange={(e) => {
						setDraft(e.target.value);
						select(false);
					}}
					onClick={() => select(false)}
					onFocus={() => select(false)}
					onKeyDown={(e) => {
						if (e.nativeEvent.isComposing || e.keyCode === 229) return;
						if (quote && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "a") {
							e.preventDefault();
							select(true);
							e.currentTarget.select();
							return;
						}
						if (quote && selected && (e.key === "Backspace" || e.key === "Delete")) {
							e.preventDefault();
							setDraft("");
							remove();
							return;
						}
						select(false);
						if (
							quote &&
							e.key === "Backspace" &&
							!e.currentTarget.selectionStart &&
							!e.currentTarget.selectionEnd
						) {
							e.preventDefault();
							select(true);
							e.currentTarget.parentElement?.querySelector<HTMLButtonElement>("[data-side-quote]")?.focus();
						}
						if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer:coarse)").matches) {
							e.preventDefault();
							if (!e.repeat) void send();
						}
					}}
				/>
				<div className={s.controls}>
					{busy ? (
						<button type="button" data-stop="" className={s.primary} onClick={() => controller.current?.abort()}>
							Stop
						</button>
					) : (
						<button
							type="button"
							className={s.primary}
							aria-label="Send"
							disabled={!draft.trim()}
							onClick={() => void send()}
						>
							<ArrowUpwardIcon />
						</button>
					)}
				</div>
			</div>
		</aside>
	);
}
