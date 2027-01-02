import { ComposerHost } from "./composer-host.tsx";
import { CardTyping } from "./card-typing.tsx";
import { DockRoom, restoreDockRoom } from "./dock-room.tsx";
import { StartCenter } from "./start-center.tsx";
import {RailFootView} from '@earendil-works/pi-roam/v1/web/coding';
import {Footer,Resume,resume} from './resume.tsx';
import { composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { AppearanceRow, appearancePart, editor } from "./appearance-row.tsx";
import { DeviceRow } from "./device/device-detail.tsx";
import { AiGuide } from "./ai-guide.tsx";
import { registerNavigation } from "./navigation/register.tsx";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	ChevronLeftIcon,
	MenuBookIcon,
	PiSettings,
	command,
	componentOf,
	Components,
	type Command,
	pageHold,
	plugin,
	useAction,
	useCommand,
	useMe,
	useMessages,
	usePageSlot,
	ValueRow,
	SheetFrame,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute, messages as chromeMessages } from "@earendil-works/pi-roam/v1/web/chrome";
import { modalRouteView, type ModalRouteProps, openModalRoute, useModalRouteHref, useModalRouteView } from "@earendil-works/pi-roam/v1/web/kit";
import { PaneTabMenu } from "@earendil-works/pi-roam/v1/web/layout";
import { FloatMenu } from "./tabs.tsx";
import { preferenceSection, preferenceView } from "@earendil-works/pi-roam/v1/web/preferences";
import { type KeyboardEvent, type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { editorScroll, focusSheetButton, useAppearanceClose, usePreferenceReturn } from './editor-return.ts';
import { useAppearanceRead, useCurrent, useSave } from "./current.ts";
import { DiscardPrompt, type ExitRequest, useEditorExit } from './editor-exit.tsx';
import { Catalog, ThemeStep } from './catalog.tsx';
import { useDraft } from './draft.ts';
import { SizeStep } from './typography.tsx';
import { changes, nameOf, same, stock } from "./looks.ts";
import { Active, messages, type Selection } from "./plugin.ts";
import "./appearance.css";
import "./roles.css";
import './reading.css';
import { paint } from './paint.ts';
import "./compatibility.css";
import "./workspace.css";
import "./conversation.css";
import "./composer.css";
import "./suggestions.css";
import "./activity.css";
import "./approvals.css";
import "./artifacts.css";
import "./settings.css";
import "./collaboration.css";
import "./account-pages.css";
import "./tool-rows.css";
import "./menus.css";
import "./motion.css";
import "./arrival.css";
import styles from "./picker.module.css";

const web = plugin("son.appearance");


const trial = web.pageSlot<Selection | null>("trial", { initial: null });
// Neither slot is persisted. The first belongs only to the open editor, the second
// to the originating person and page; a second browser never sees either.
type Recovery = { before: Selection; applied: Selection; person: string } & (
	| { kind: "saving" | "undo" | "undoing" }
	| { kind: "failed"; error: string }
);
const recovery = web.pageSlot<Recovery | null>("save", { initial: null });
const noticeTarget = web.pageSlot<string | null>("notice", { initial: null });

function pending(value: Recovery | null) {
	return value?.kind === "saving" || value?.kind === "undoing";
}
const recentChats: Command = {
	id: web.id("recent-chats"),
	title: messages.message("recentChats"),
};
const changeAppearance: Command = {
	id: web.id("change-appearance"),
	title: messages.message("changeAppearance"),
	searchTerms: [messages.message('title'), messages.message('look'), messages.message('typeSearch')],
};
const backToSample: Command = {
	id: web.id("back-to-sample"),
	title: messages.message("back"),
	keys: ["escape"],
};

export default defineFacet((host, self) => {
	registerNavigation(host, self);
	restoreDockRoom();
	composerPart(self, { slot: "below", part: web.id("start-center"), component: StartCenter });
	composerPart(self, { slot: "below", part: web.id("dock-room"), component: DockRoom });
	composerPart(self, { slot: "below", part: web.id("card-typing"), component: CardTyping });
	composerPart(self, { slot: "below", part: web.id("composer-host"), component: ComposerHost });
	self.contribute(Translations, messages.translations);
	pageHold(self, AppearanceHold);
	self.contribute(PiSettings, [
		{ slot: 'things', part: appearancePart, order: 10, component: AppearanceRow },
		{ slot: 'this-pi', part: web.id('device-usage'), order: 20, component: DeviceRow },
	]);
	self.contribute(Components, [componentOf(RailFootView,Footer,{replaces:true}), componentOf(PaneTabMenu, FloatMenu, { replaces: true })]);
	command(self, backToSample);
	command(self, changeAppearance);
	command(self, recentChats);
	modalRouteView(self, { id: resume, component: Resume });
	preferenceSection(self, { name: "ai-tools", title: messages.message("aiTools"), icon: MenuBookIcon, component: AiGuide });
	preferenceView(self, {
		preference: Active,
		group: chromeMessages.message("appearance"),
		title: messages.message("look"),
		component: CurrentRow,
	});
	modalRouteView(self, { id: editor, component: EditorRoute });
});

function AppearanceHold() {
	const saved = useCurrent();
	const [preview] = usePageSlot(trial);
	const current = preview ?? saved;
	useLayoutEffect(() => current && paint(document.documentElement, current), [current]);
	const [state, setState] = usePageSlot(recovery);
	const [targetId] = usePageSlot(noticeTarget);
	const me = useMe();
	const modal = useModalRouteView();
	useCommand(recentChats, me?.kind === "person" && modal.kind === "none"
		? () => openModalRoute(resume) : undefined);
	useCommand(changeAppearance, me?.kind === "person" && saved && !pending(state) && modal.kind === "none"
		? () => openModalRoute(editor) : undefined);
	// Unstored slots outlive a plugin reload, but a pending response must not
	// resurrect an old Undo after the user unloaded Appearance.
	useLayoutEffect(() => () => setState(null), [setState]);
	const mine = state && me?.kind === "person" && me.person === state.person;
	const stale = state?.kind === "undo" && saved && (!same(saved, state.applied) || saved.retired !== state.applied.retired);
	useLayoutEffect(() => {
		if (state && (!mine || stale)) setState(null);
	}, [mine, stale, state, setState]);
	if (!mine || stale || !saved || state.kind === "saving") return null;
	// Move only the notice DOM, never the action that owns a pending Undo.
	const target = targetId ? document.getElementById(targetId) : null;
	if (state.kind !== "failed") return <UndoNotice value={state} target={target} />;
	const notice = (
		<aside className={styles.notice} onKeyDown={activateButton}>
			<span role="alert">{state.error}</span>
			<button type="button" className={styles.button} onClick={() => openModalRoute(editor)}>
				Review draft
			</button>
			<button type="button" className={styles.button} onClick={() => setState(null)}>
				Dismiss
			</button>
		</aside>
	);
	return target ? createPortal(notice, target) : notice;
}

function UndoNotice({ value, target }: { value: Recovery; target: HTMLElement | null }) {
	const [, setState] = usePageSlot(recovery);
	const save = useSave();
	const action = useAction();
	const [paused, pause] = useState(false);
	const failed = action.error;
	const busy = pending(value) || action.pending;
	useEffect(() => pause(false), [target]);
	useEffect(() => {
		if (target || paused || failed || busy) return;
		const timer = window.setTimeout(() => setState(current => current === value ? null : current), 30000);
		return () => window.clearTimeout(timer);
	}, [target, paused, failed, busy, setState, value]);
	function returnToAppearance() {
		const opener = target?.parentElement?.querySelector<HTMLButtonElement>('button[data-appearance-preference]:enabled');
		if (opener?.isConnected && opener.checkVisibility()) opener.focus();
	}
	async function undo() {
		if (busy) return;
		const request = { ...value, kind: "undoing" } as const;
		setState(request);
		const result = await action.run((ctx) => save(value.before, ctx));
		const canRestore = () => document.activeElement === document.body ||
			target?.contains(document.activeElement) || document.activeElement === target?.closest("[role=dialog]");
		const restore = result.kind === "done" && canRestore();
		setState((previous) => (previous !== request ? previous : result.kind === "done" ? null : value));
		if (restore) requestAnimationFrame(() => {
			if (target?.isConnected && canRestore()) returnToAppearance();
		});
	}
	const notice = (
		<aside
			className={styles.notice}
			aria-label="ThemUI applied"
			onKeyDown={activateButton}
			onFocus={() => pause(true)}
			onBlur={() => pause(false)}
		>
			<span role="status">{nameOf(value.applied)} applied</span>
			<button type="button" className={styles.button} disabled={busy} onClick={undo}>
				Undo
			</button>
			<button
				type="button"
				className={styles.button}
				aria-label="Dismiss"
				disabled={busy}
				onClick={() => {
					returnToAppearance();
					setState(null);
				}}
			>
				×
			</button>
			{failed && <div role="alert">{failed}</div>}
		</aside>
	);
	return target ? createPortal(notice, target) : notice;
}

// Roam handles Enter at page level and may suppress the browser's synthesized click.
function activateButton(event: KeyboardEvent<HTMLElement>) {
	activateOnEnter(event.nativeEvent);
}

function activateOnEnter(event: globalThis.KeyboardEvent) {
	if (event.key !== "Enter" || event.isComposing || !(event.target instanceof HTMLButtonElement)) return;
	event.preventDefault();
	if (!event.repeat) event.target.click();
}

function preferenceLabel(node: HTMLSpanElement | null) {
	const button = node?.closest("button");
	if (!button) return;
	button.addEventListener("keydown", activateOnEnter);
	return () => button.removeEventListener("keydown", activateOnEnter);
}

function NoticeSlot() {
	const [, setNoticeTarget] = usePageSlot(noticeTarget);
	const targetId = useId();
	useLayoutEffect(() => {
		setNoticeTarget(targetId);
		return () => setNoticeTarget((id) => id === targetId ? null : id);
	}, [setNoticeTarget, targetId]);
	return <li id={targetId} className={styles.noticeSlot} />;
}

function CurrentRow({ label }: { label: string }) {
	const [transaction] = usePageSlot(recovery);
	const { selection: current, error } = useAppearanceRead();
	const href = useModalRouteHref()(MeModalRoute, meRoute.format({ kind: 'preferences' }));
	const { opener, remember } = usePreferenceReturn(href);
	const choose = () => {
		remember();
		openModalRoute(editor);
	};
	return (
		<>
			<ValueRow
				label={
					<span ref={(node) => {
						opener.current = node;
						return preferenceLabel(node);
					}}>
						{label}
					</span>
				}
				description={current && `Chat ${current.chat} px`}
				value={current ? nameOf(current) : error ? "Couldn’t load" : "Loading…"}
				onChoose={(current || error) && !pending(transaction) ? choose : undefined}
				data={{ "data-appearance-preference": "" }}
			/>
			<NoticeSlot />
		</>
	);
}

function EditorRoute({ close }: ModalRouteProps) {
	const [target, setTarget] = useState<HTMLElement | null>(null);
	const sheet = useSheet();
	const trying = sheet.isOpen("appearance-try");
	const done = useAppearanceClose(trying, close);
	const exit: ExitRequest = useRef(null);
	return (
		<>
			{!trying && (
				<SheetFrame title="Themes and text" onClose={() => (exit.current ?? done)()}>
					<div data-standalone-appearance="" className={styles.standalone} ref={setTarget} />
				</SheetFrame>
			)}
			<InlineAppearance
				exit={exit}
				target={target}
				done={done}
				trying={trying}
				onTry={() => sheet.open('appearance-try')}
				onBack={sheet.close}
			/>
		</>
	);
}

type InlineAppearanceProps = {
	exit: ExitRequest;
	target: HTMLElement | null;
	done: () => void;
	trying: boolean;
	onTry: () => void;
	onBack: () => void;
};
function InlineAppearance(inline: InlineAppearanceProps) {
	const { selection: current, error } = useAppearanceRead();
	const me = useMe();
	// Hold the editor open across a transient connection loss, but never carry a
	// draft between people. The last known selection is not permission to save.
	const person = me?.kind === "person" ? me.person : undefined;
	const known = useRef<{ person: string; value: Selection } | undefined>(undefined);
	useLayoutEffect(() => {
		if (!person || error === "unavailable") known.current = undefined;
		else if (current) known.current = { person, value: current };
	}, [current, error, person]);
	const shown = current ?? (known.current?.person === person ? known.current?.value : undefined);
	if (!shown || !person || error === "unavailable") {
		const status = error ? (
			<p role="alert" data-son-appearance-editor="">
				{error === 'unavailable' ? 'Personal appearance is unavailable.'
					: error === 'incompatible' ? 'This version cannot read your appearance settings.'
					: 'Couldn’t load appearance. Close and reopen to retry.'}
			</p>
		) : <p role="status" data-son-appearance-editor="">Loading appearance…</p>;
		return inline.target && createPortal(status, inline.target);
	}
	return <Editor key={person} person={person} current={shown} ready={!!current} close={inline.done} inline={inline} />;
}

function Editor({
	current,
	person,
	close,
	ready,
	inline,
}: {
	current: Selection;
	person: string;
	close: () => void;
	ready: boolean;
	inline: InlineAppearanceProps;
}) {
	const [transaction, setTransaction] = usePageSlot(recovery);
	const [retry] = useState(() =>
		transaction?.kind === "failed" && transaction.person === person ? transaction : null,
	);
	useLayoutEffect(() => {
		if (retry) setTransaction(null);
	}, [retry, setTransaction]);
	const model = useDraft(retry?.applied ?? current, retry?.before ?? current, current);
	const { reviewed, review } = model;
	const draft = model.value;
	const { t } = useMessages(messages);
	const { trying, onBack: leaveTrial } = inline;
	const [comparing, compare] = useState(false);
	const [trialSize, setTrialSize] = useState<keyof typeof model.sizes>("chat");
	const [, preview] = usePageSlot(trial);
	const back = useRef<HTMLButtonElement>(null);
	const trialBar = useRef<HTMLElement>(null);
	const position = useRef<number | null>(null);
	function restoreTrialButton(button: HTMLButtonElement | null) {
		const top = position.current;
		if (!button || top === null) return;
		return focusSheetButton(button, (canFocus) => {
			position.current = null;
			const scroll = editorScroll(button);
			if (canFocus && scroll) scroll.scrollTop = top;
		});
	}
	useCommand(backToSample, trying ? leaveTrial : undefined);
	useLayoutEffect(() => {
		const bar = trialBar.current;
		if (!trying || !bar) return;
		back.current?.focus({ preventScroll: true });
		// The preview's interface size is applied after this layout effect.
		const frame = requestAnimationFrame(() => {
			if (back.current === document.activeElement)
				back.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
		});
		// Reserve only the measured height. A fixed overlay would cover either
		// navigation or the unsent message, particularly with large phone text.
		const root = document.documentElement;
		const measure = () => root.style.setProperty("--son-trial-height", `${bar.offsetHeight}px`);
		const observer = new ResizeObserver(measure);
		root.setAttribute("data-son-trial", "");
		measure();
		observer.observe(bar);
		return () => {
			cancelAnimationFrame(frame);
			observer.disconnect();
			root.removeAttribute("data-son-trial");
			root.style.removeProperty("--son-trial-height");
		};
	}, [trying]);
	useLayoutEffect(() => {
		if (!trying || comparing) return;
		preview(draft);
		return () => preview(null);
	}, [trying, comparing, draft, preview]);
	const save = useSave();
	const action = useAction();
	const active = useRef(false);
	useLayoutEffect(() => {
		active.current = true;
		return () => {
			active.current = false;
		};
	}, []);
	const conflict = !action.pending && !same(reviewed, current) && !same(current, draft);
	const canApply =
		ready && !pending(transaction) && !conflict && !action.pending && !same(current, draft) &&
		!(trying && comparing) && !model.showSaved;
	async function apply() {
		if (!canApply) return;
		// Browser Back may remove the modal while the host is still saving. Complete
		// the originating page's operation without closing a different route.
		const applied = draft.palette === "default" && current.retired ? { ...draft, retired: current.retired } : draft;
		const request = { kind: "saving", person, applied, before: current } as const;
		setTransaction(request);
		const result = await action.run((ctx) => save(applied, ctx));
		setTransaction((previous) => {
			if (previous !== request) return previous;
			if (result.kind === "done") return { ...request, kind: "undo" };
			if (result.kind === "failed" && !active.current) return { ...request, kind: "failed", error: result.error };
			return null;
		});
		if (!active.current) return;
		if (result.kind === "done") close();
		else if (result.kind === "failed" && trying) leaveTrial();
	}
	const summary = changes(current, draft);
	const exit = useEditorExit(inline.exit, !!summary, !!inline.target, trying, close);
	const actions = (
		<>
			<button type="button" className={styles.button} disabled={action.pending || (!trying && !summary)} onClick={close}>
				Discard
			</button>
			<button type="button" data-appearance-apply="" className={styles.primary} disabled={!canApply} onClick={apply}>
				{action.pending ? "Saving…" : "Apply"}
			</button>
		</>
	);
	// The button goes away with the warning, so hand its focus to the action it frees.
	function keepDraft(event: MouseEvent<HTMLButtonElement>) {
		const bar = event.currentTarget.closest("footer, aside");
		flushSync(() => review(current));
		const find = (selector: string) => bar?.querySelector<HTMLButtonElement>(selector);
		(find("[data-appearance-apply]:enabled") ?? find("button:enabled"))?.focus();
	}
	const error = !ready ? (
		<div role="alert">Waiting for saved ThemUI settings…</div>
	) : conflict ? (
		<div className={styles.warning} role="alert">
			<span>
				ThemUI settings changed elsewhere: {changes(reviewed, current)}. Discard to use it, or keep this draft to replace it.
			</span>
			<button className={styles.button} type="button" onClick={keepDraft}>
				Keep draft
			</button>
		</div>
	) : (
		action.error && <div role="alert">{action.error}</div>
	);
	if (trying) {
		const labelSize = Math.max(stock.uiSize, current.uiSize, draft.uiSize);
		return (
			<aside
				ref={trialBar}
				aria-label="ThemUI preview"
				className={styles.trial}
				style={{ fontSize: `${labelSize / 16}rem` }}
				onKeyDown={activateButton}
			>
				<div className={styles.toolbar}>
					<div className={styles.compare}>
						<ThemeStep draft={model} current={current} comparing={comparing} pending={action.pending} changed={!!summary} />
						<button className={styles.button} type="button" disabled={action.pending} onClick={() => compare(!comparing)}>
							{comparing ? "Show preview" : "Show saved"}
						</button>
					</div>
					<SizeStep draft={model} current={current} size={trialSize} onSize={setTrialSize} comparing={comparing} pending={action.pending} />
					<div className={styles.actions}>
						<button ref={back} type="button" className={styles.button} disabled={action.pending} onClick={leaveTrial}>
							<ChevronLeftIcon />
							{t("back")}
						</button>
						{actions}
					</div>
				</div>
				{error}
			</aside>
		);
	}
	const editorBody = (
			<div className={styles.editor} data-son-appearance-editor="inline" onKeyDown={activateButton}>
				<div data-editor-scroll="" className={styles.content} inert={action.pending}>
					<Catalog draft={model} current={current} exit={exit} />
				</div>
				{exit.confirm && <DiscardPrompt keep={exit.keep} discard={exit.discard} />}
				{/* Always here: a bar that arrived with the first change put Apply under the finger still pressing + or −. */}
				<footer className={styles.footer}>
					{error}
					<div role="status" className={styles.quiet}>
						{summary ? `Unsaved: ${summary}` : model.mode === model.native && "No unsaved changes"}
						{model.mode !== model.native && `${summary ? " · " : ""}Preview only. Workspace stays ${model.native}.`}
					</div>
					<div className={styles.actions}>
						<button
							ref={restoreTrialButton}
							data-appearance-try=""
							type="button"
							disabled={action.pending || model.showSaved || !(summary || error || model.mode !== model.native)}
							className={styles.button}
							onClick={() => {
								compare(false);
								const scroll = editorScroll(inline.target);
								position.current = scroll?.scrollTop ?? 0;
								inline.onTry();
							}}
						>
							{model.mode !== model.native ? `Try in workspace (${model.native})` : "Try in workspace"}
						</button>
						{actions}
					</div>
				</footer>
			</div>
	);
	return inline.target ? createPortal(editorBody, inline.target) : null;
}
