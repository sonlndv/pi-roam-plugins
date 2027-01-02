import { Sidebar, IconButton } from '@earendil-works/elanor-react';
import { PI_WORKSPACE, RolePlaces, Workspace } from '@earendil-works/pi-roam/v1';
import { messages } from '@earendil-works/pi-roam/v1/coding';
import { HomeApp } from '@earendil-works/pi-roam/v1/home';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import {
  ChevronRightIcon,
  DockToRightIcon,
  homePath,
  InboxIcon,
  LayersIcon,
  PiMark,
  plugin,
  SettingsIcon,
  SheetFrame,
  useHeld,
  useLinkHref,
  useLinks,
  useMessages,
  usePageSlot,
  usePreHold,
  useRegistry,
  useWorkspace,
} from '@earendil-works/pi-roam/v1/web';
import { type RailFootModel } from '@earendil-works/pi-roam/v1/web/coding';
import { Commands, openModalRoute, useRoute } from '@earendil-works/pi-roam/v1/web/kit';
import { bindDrawerClose } from './navigation/drawer.ts';
import styles from './resume.module.css';
export const resume = plugin('son.appearance').modalRoute('home');
const sessions = {
  under: PI_WORKSPACE,
  kind: SessionWorkspace.name,
  containers: false,
  makes: '',
  activity: true,
};
/** How many named chats the rail lists, so Home can open at the size it will have. */
export const HomeChats = plugin('son.appearance').pageSlot<number | null>('home-chats', { initial: null });
const LIST = ['list'] as const;
const INFO = ['info'] as const;
const RECENT = 6;
/** Asks for what Home shows when the pointer or the focus reaches its button, as Pi does for a chat's link. */
export function useHomeAhead() {
  const preHold = usePreHold();
  const ask = () => {
    preHold(RolePlaces, sessions, LIST);
    preHold(Workspace, { workspace: PI_WORKSPACE }, INFO);
  };
  return { onPointerEnter: ask, onPointerDown: ask, onFocus: ask };
}
/** The room `chats` rows will take, from the same elements, so text size and spacing cannot drift apart. */
function Room({ chats }: { chats: number }) {
  const line = '\u00a0';
  if (!chats) return null;
  return (
    <div className={styles.room} aria-hidden="true" inert>
      <button className={styles.hero}>
        <small>{line}</small>
        <strong>{line}</strong>
        <span>
          {line} <ChevronRightIcon />
        </span>
      </button>
      {chats > 1 && (
        <section>
          <h3>{line}</h3>
          {Array.from({ length: Math.min(chats - 1, RECENT) }, (_, i) => (
            <button key={i}>
              <span>
                {line}
                <small>{line}</small>
              </span>
              <ChevronRightIcon />
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
const status = { 'needs-you': 'Needs you', working: 'Working', failed: 'Failed', none: '' };
export function Resume({ close }: { close: () => void }) {
  const held = useHeld(RolePlaces, sessions, LIST);
  const links = useLinks();
  const href = useLinkHref();
  const route = useRoute();
  const [chats] = usePageSlot(HomeChats);
  const global = useWorkspace(PI_WORKSPACE, INFO);
  const current = route.kind === 'target' ? route.target.workspace : undefined;
  const rows =
    held.kind === 'ready'
      ? held.held.data.list.rows
          .filter((r) => r.name || r.workspace === current)
          .sort((a, b) => (b.activity?.touchedAt ?? 0) - (a.activity?.touchedAt ?? 0))
      : [];
  const active = rows.find((r) => r.workspace === current) ?? rows[0];
  const others = rows.filter((r) => r !== active);
  const reading = !!active && active.workspace === current;
  const settings =
    global.kind === 'ready' && global.held.data.info.present
      ? links.href({ kind: 'workspace', workspace: global.held.data.info.workspace }, { kind: 'settings' })
      : undefined;
  const asks = (r: (typeof rows)[number]) =>
    r.activity?.attention === 'needs-you' || r.activity?.attention === 'failed';
  // One list, so the window has one size however many chats need you. Those come first.
  const first = others.filter(asks).slice(0, 3);
  const recent = [...first, ...others.filter((r) => !first.includes(r))].slice(0, RECENT);
  const project = (r: (typeof rows)[number]) => (r.path.length > 2 ? r.path.at(-2)?.name : 'No project');
  return (
    <SheetFrame title="Home" onClose={close}>
      <div data-son-resume="" className={styles.resume} aria-busy={held.kind === 'loading'}>
        {held.kind !== 'ready' ? (
          <p role="status">{held.kind === 'loading' ? 'Loading chats…' : 'Recent chats unavailable'}</p>
        ) : !rows.length ? (
          <p>No recent chats. Start a new chat from the sidebar.</p>
        ) : null}
        {held.kind === 'loading' && <Room chats={chats ?? RECENT + 1} />}
        {/* Nothing to resume while that chat is already open, so Pi's own Settings take its place. */}
        {settings && reading ? (
          <a className={styles.hero} data-son-global-settings="" href={settings}>
            <small>For this Pi</small>
            <strong>Global Settings</strong>
            <ChevronRightIcon />
          </a>
        ) : active && (
          <button
            className={styles.hero}
            data-resume-session={active.workspace}
            onClick={
              active.workspace === current
                ? close
                : () => links.open({ kind: 'workspace', workspace: active.workspace })
            }
          >
            <small>
              {project(active)}
              {active.activity && status[active.activity.attention] && ` · ${status[active.activity.attention]}`}
            </small>
            <strong>{active.name || 'Current chat'}</strong>
            <span>
              Resume work <ChevronRightIcon />
            </span>
          </button>
        )}
        {recent.length > 0 && (
          <section>
            <h3>Recent chats</h3>
            {recent.map((r) => {
              const tag = r.activity && status[r.activity.attention];
              return (
                <button
                  key={r.workspace}
                  data-resume-session={r.workspace}
                  onClick={() => links.open({ kind: 'workspace', workspace: r.workspace })}
                >
                  <span>
                    {r.name || 'Current chat'}
                    <small>{project(r)}</small>
                  </span>
                  {tag && <small data-asks={asks(r) || undefined}>{tag}</small>}
                  <ChevronRightIcon />
                </button>
              );
            })}
          </section>
        )}
        {settings && !reading && (
          <a data-son-global-settings="" href={settings}>
            <span>Global Settings</span>
            <ChevronRightIcon />
          </a>
        )}
        <a data-son-apps="" href={href(homePath([], HomeApp))}>
          <span>Apps and Global items</span>
          <ChevronRightIcon />
        </a>
      </div>
    </SheetFrame>
  );
}
// Pi's command icons describe the current state; the accessible name describes the next one.
const turn = {
  none: ['content', 'showContent', 'pi.coding.hide-things'],
  content: ['all', 'showAllThings', 'pi.coding.show-content'],
  all: ['none', 'hideThings', 'pi.coding.show-all-things'],
} as const;
export function Footer({ model }: { model: RailFootModel }) {
  const { frame, settings, inbox, things } = model;
  const compact = frame.kind === 'sidebar' && frame.collapsed;
  const { t } = useMessages(messages);
  const ahead = useHomeAhead();
  const [next, label, current] = turn[things.shown];
  const ThingsIcon = useRegistry(Commands)?.get(current)?.value.icon ?? LayersIcon;
  const mark = (
    <button
      data-coding-pi-mark=""
      title={t('home')}
      aria-label={t('home')}
      {...ahead}
      onClick={() => openModalRoute(resume)}
    >
      <PiMark size={20} />
    </button>
  );
  const mail = inbox && (
    <IconButton
      density="compact"
      aria-current={inbox.pressed ? 'page' : undefined}
      aria-pressed={inbox.pressed}
      aria-label={inbox.label}
      title={inbox.tip}
      data-coding-inbox-entry=""
      onClick={inbox.toggle}
    >
      <InboxIcon />
      {inbox.waiting && <i aria-hidden="true" data-coding-inbox-badge="" />}
    </IconButton>
  );
  const collapse = compact ? t('expandRail') : t('collapseRail');
  return (
    <div
      ref={frame.kind === 'drawer' ? (node) => bindDrawerClose(node, frame.close) : undefined}
      className={styles.foot}
      data-coding-rail-foot=""
      data-compact={compact || undefined}
    >
      {frame.kind === 'sidebar' && (
        <Sidebar.Trigger
          aria-expanded={!compact}
          aria-pressed={undefined}
          title={collapse}
          aria-label={collapse}
          data-coding-rail-collapse=""
        >
          <DockToRightIcon />
        </Sidebar.Trigger>
      )}
      {mail}
      {!compact && (
        <IconButton
          density="compact"
          data-coding-things-switch={things.shown}
          title={t(label)}
          aria-label={t(label)}
          onClick={() => things.show(next)}
        >
          <ThingsIcon />
        </IconButton>
      )}
      {settings && (
        <IconButton
          density="compact"
          data-coding-pi-settings={settings.pressed ? 'on' : 'off'}
          aria-pressed={settings.pressed}
          aria-label={t('settings')}
          title={t('settings')}
          onClick={settings.toggle}
        >
          <SettingsIcon />
        </IconButton>
      )}
      {compact && mark}
    </div>
  );
}
