import {
	ActionRow,
	ChatBubbleIcon,
	ChoiceRow,
	CloseIcon,
	DescriptionIcon,
	Menu,
	RowList,
	RowSheet,
	useMessages,
	useNarrowViewport,
	usePopup,
	ViewAgendaIcon,
} from "@earendil-works/pi-roam/v1/web";
import { useSessionTabs } from "@earendil-works/pi-roam/v1/web/coding";
import type { PaneTabMenuProps } from "@earendil-works/pi-roam/v1/web/layout";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { messages } from "./plugin.ts";
import { useWorkspaceContext } from "./workspace-context.ts";
import styles from "./tabs.module.css";
import "./tabs.css";

type Tab = PaneTabMenuProps["tabs"][number];

// Scroll just this band's horizontal viewport. Never move the page, change
// focus, or pull the strip back while someone browses its other tabs.
function useRevealTab({ shown, tabs }: PaneTabMenuProps, narrow: boolean) {
	const trigger = useRef<HTMLButtonElement>(null);
	useLayoutEffect(() => {
		if (narrow || tabs.length < 2) return;
		const band = trigger.current?.closest("[data-pane-tabs]");
		const tab = band?.querySelector<HTMLElement>(`[data-pane-tab="${CSS.escape(shown)}"]`);
		const strip = tab?.closest('[role="tablist"]')?.parentElement;
		if (!strip || !tab) return; // The phone strip does its own reveal.
		const reveal = () => {
			const view = strip.getBoundingClientRect();
			const item = tab.getBoundingClientRect();
			if (!view.width || item.width > view.width) return;
			const pad = Math.min(12, (view.width - item.width) / 2);
			if (item.left < view.left + pad) strip.scrollLeft += item.left - view.left - pad;
			else if (item.right > view.right - pad) strip.scrollLeft += item.right - view.right + pad;
		};
		reveal();
		const observer = new ResizeObserver(reveal);
		observer.observe(strip);
		observer.observe(tab);
		return () => observer.disconnect();
	}, [shown, tabs.length, narrow]);
	return trigger;
}

function revealSelection(list: HTMLDivElement | null) {
	if (!list) return;
	const selection = list.querySelector('[data-pane-pick][aria-current="true"]');
	if (selection && list.querySelector("[data-son-keep-preview]")) {
		// Reveal both controls without scrolling the sheet header out of view.
		list.scrollTop += selection.getBoundingClientRect().top - list.getBoundingClientRect().top;
	} else {
		selection?.scrollIntoView({ block: "nearest" });
	}
}

// Both menus consume Pi's own ordered group. Only Coding's session model
// exposes keep; never infer a preview from the file name or its typography.
function useChoices({ tabs, shown, onClose }: PaneTabMenuProps) {
	const { t } = useMessages(messages);
	const session = useSessionTabs();
	const pending = new Set(session?.views.filter((view) => view.pending).map((view) => view.pane));
	const actions: { label: string; run: () => void }[] = [];
	const index = tabs.findIndex((tab) => tab.pane === shown);
	const current = tabs[index];
	const closable = tabs.filter((tab) => tab.closable);
	const close = (label: string, targets: readonly Tab[]) => {
		if (targets.length) actions.push({ label, run: () => onClose(targets.map((tab) => tab.pane)) });
	};
	const keep = session && current && pending.has(shown) ? () => session.keep(shown) : undefined;
	if (keep) actions.push({ label: t("keep"), run: keep });
	if (current?.closable) {
		close(t("closeTab"), [current]);
		close(
			t("closeOthers"),
			closable.filter((tab) => tab !== current),
		);
		close(
			t("closeRight"),
			tabs.slice(index + 1).filter((tab) => tab.closable),
		);
	}
	if (current && (!current.closable || closable.length > 1)) close(t("closeAll"), closable);
	const mark = (tab: Tab) =>
		!pending.has(tab.pane) && !tab.unseen ? null : (
			<>
				{pending.has(tab.pane) && <span className={styles.preview}>{t("preview")}</span>}
				{tab.unseen && (
					<span className={styles.dot} data-pane-unseen={tab.pane} aria-label={t("unseen")} role="img" />
				)}
			</>
		);
	// Pi gives its chat no drawing. A page of text is what a file wears.
	const chat = new Set(session?.views.filter((view) => view.kind === "transcript").map((view) => view.pane));
	const drawing = (tab: Tab) => tab.icon ?? (chat.has(tab.pane) ? ChatBubbleIcon : DescriptionIcon);
	return { actions, mark, drawing, session, keep };
}

// Only use spare space in a solo transcript band. Pi keeps the Chat tab,
// its accessible name, keyboard handling and split placement.
function ChatPath() {
	const { project, chat } = useWorkspaceContext();
	if (!chat?.name) return null;
	return (
		<span className={styles.path} data-son-chat-path={project?.name ? 'project' : 'chat'}>
			{project?.name && <><bdi title={project.name}>{project.name}</bdi><span> / </span></>}
			<bdi title={chat.name}>{chat.name}</bdi>
		</span>
	);
}

export function FloatMenu(props: PaneTabMenuProps) {
	const { tabs, shown, onShow } = props;
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [open, setOpen] = useState(false);
	const trigger = useRevealTab(props, narrow);
	const popup = usePopup();
	const { actions, mark, drawing, session, keep } = useChoices(props);
	const hasMenu = tabs.length > 1 || !!tabs[0]?.closable;
	useLayoutEffect(() => {
		if (!narrow || !hasMenu) setOpen(false);
	}, [narrow, hasMenu]);
	if (!tabs.length) return null;
	if (!hasMenu) {
		return !narrow && session?.views.some(view => view.pane === shown && view.kind === "transcript")
			? <ChatPath /> : null;
	}
	const count = (
		<button
			type="button"
			ref={trigger}
			className={styles.count}
			data-pane-group-menu=""
			aria-label={t("tabActions")}
			aria-description={t("openTabs", tabs.length)}
			aria-haspopup={narrow ? "dialog" : "menu"}
			onClick={narrow ? () => setOpen(true) : undefined}
		>
			<span aria-hidden="true">{tabs.length}</span>
		</button>
	);
	if (narrow) {
		const closeActions = actions.filter(({ run }) => run !== keep);
		return (
			<>
				{count}
				{open && (
					<RowSheet
						data={{ "data-pane-menu": shown }}
						Icon={ViewAgendaIcon}
						line={null}
						title={t("openTabs", tabs.length)}
						onClose={() => setOpen(false)}
					>
						{({ close }) => (
							<div className={styles.sheet} ref={revealSelection}>
								<RowList>
									{tabs.map((tab) => (
										<Fragment key={tab.pane}>
											<ChoiceRow
												data={{ "data-pane-pick": tab.pane }}
												name={tab.title}
												current={tab.pane === shown}
												Icon={drawing(tab)}
												end={mark(tab)}
												onChoose={() => {
													close();
													onShow(tab.pane);
												}}
											/>
											{keep && tab.pane === shown && (
												<ActionRow
													label={t("keep")}
													data={{ "data-son-keep-preview": "" }}
													plain
													onChoose={() => {
														close();
														keep();
													}}
												/>
											)}
										</Fragment>
									))}
								</RowList>
								{closeActions.length > 0 && (
									<RowList>
										{closeActions.map(({ label, run }) => (
											<ActionRow
												key={label}
												label={label}
												Icon={CloseIcon}
												plain
												onChoose={() => {
													close();
													run();
												}}
											/>
										))}
									</RowList>
								)}
							</div>
						)}
					</RowSheet>
				)}
			</>
		);
	}
	return (
		<Menu.Root popup={popup}>
			{keep && (
				<button
					type="button"
					className={styles.keep}
					data-son-keep=""
					aria-label={t("keep")}
					aria-description={t("preview")}
					title={t("keep")}
					onClick={() => {
						// The action disappears when kept. Return focus to its native tab.
						trigger.current?.closest("[data-pane-tabs]")
							?.querySelector<HTMLElement>('[data-pane-tab][data-active] [role="tab"]')
							?.focus({ preventScroll: true });
						keep();
					}}
				>
					<span>{t("preview")}</span>
					{t("keepShort")}
				</button>
			)}
			<Menu.Trigger render={count} />
			<Menu.Portal>
				<Menu.Positioner align="end" sideOffset={4}>
					<Menu.Popup className={styles.menu} data-pane-menu={shown}>
						{tabs.length > 1 &&
							tabs.map((tab) => {
								const Icon = drawing(tab);
								return (
									<Menu.Item
										key={tab.pane}
										title={tab.title}
										data-pane-pick={tab.pane}
										aria-current={tab.pane === shown ? "true" : undefined}
										icon={<Icon />}
										endAdornment={mark(tab)}
										onClick={() => onShow(tab.pane)}
									>
										{tab.title}
									</Menu.Item>
								);
							})}
						{tabs.length > 1 && actions.length > 0 && <Menu.Separator />}
						{actions.map(({ label, run }) => (
							<Menu.Item key={label} onClick={run}>
								{label}
							</Menu.Item>
						))}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		</Menu.Root>
	);
}
