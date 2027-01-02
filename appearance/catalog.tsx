import { editorScroll } from './editor-return.ts';
import type { useEditorExit } from './editor-exit.tsx';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from '@earendil-works/pi-roam/v1/web';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { labels, looks, nameOf, same } from './looks.ts';
import { ACCENT_CHOICES, THEMES, type Selection } from './plugin.ts';
import type { Draft } from './draft.ts';
import { TextOptions } from './typography.tsx';
import styles from './picker.module.css';
import gallery from './gallery.module.css';
import { WorkspaceSample } from './workspace-sample.tsx';
import { ColorMode, ModeIcon } from './color-mode.tsx';

export function ThemeStep({
  draft,
  current,
  comparing,
  pending,
  changed,
}: {
  draft: Draft;
  current: Selection;
  comparing: boolean;
  pending: boolean;
  changed: boolean;
}) {
  function step(delta: number) {
    const index = (THEMES.indexOf(draft.theme) + delta + THEMES.length) % THEMES.length;
    draft.selectTheme(THEMES[index]!);
  }
  return (
    <div className={styles.themeStep} role="group" aria-label="Preview theme">
      <button
        className={styles.button}
        type="button"
        aria-label="Previous theme"
        disabled={pending || comparing}
        onClick={() => step(-1)}
      >
        <ChevronLeftIcon />
      </button>
      <span role="status" aria-atomic="true">
        <strong>{looks[comparing ? current.palette : draft.theme].name}</strong>
        <span>{comparing ? 'Saved' : changed ? 'Unsaved' : 'Preview'}</span>
      </span>
      <button
        className={styles.button}
        type="button"
        aria-label="Next theme"
        disabled={pending || comparing}
        onClick={() => step(1)}
      >
        <ChevronRightIcon />
      </button>
    </div>
  );
}

function ThemeGallery({ draft }: { draft: Draft }) {
  return (
    <fieldset className={gallery.themes} aria-label="Themes">
      {THEMES.map((key) => (
        <label key={key}>
          <input
            type="radio"
            name="appearance-theme"
            value={key}
            checked={draft.theme === key}
            onKeyDown={(event) => {
              if (event.key === ' ') event.stopPropagation();
            }}
            onChange={() => draft.selectTheme(key)}
          />
          <span aria-hidden="true" data-theme-window="" className={gallery.mini}>
            {(['light', 'dark'] as const).map((kind) => (
              <span
                key={kind}
                data-son-appearance-swatch={key}
                hidden={kind !== draft.mode}
                style={{ colorScheme: kind }}
                className={gallery.window}
              >
                <span className={gallery.rail}>
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                <span className={gallery.main}>
                  <i />
                  <i />
                  <i />
                  <span className={gallery.box} />
                </span>
              </span>
            ))}
          </span>
          <span className={gallery.caption}>
            {looks[key].name}
            {draft.theme === key && (
              <span aria-hidden="true">
                <CheckIcon />
              </span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Accent({ draft }: { draft: Draft }) {
  const { accent, palette } = draft.value;
  return (
    <div className={gallery.accents} role="group" aria-label="Accent">
      <span>Accent {accent !== 'default' && <small>{labels.accent[accent]}</small>}</span>
      <div>
        {ACCENT_CHOICES.map((key) => (
          <button
            key={key}
            type="button"
            data-accent-choice={key}
            title={labels.accent[key]}
            aria-label={labels.accent[key]}
            aria-pressed={key === accent}
            onClick={() => draft.change({ accent: key })}
          >
            {key === 'default' ? (
              'Auto'
            ) : (
              <span
                aria-hidden="true"
                data-son-appearance-swatch={palette}
                data-sample-accent={key}
                style={{ colorScheme: draft.mode }}
              >
                {key === accent && <CheckIcon />}
              </span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

function PreviewMode({ draft }: { draft: Draft }) {
  const next = draft.mode === 'dark' ? 'light' : 'dark';
  return (
    <button
      className={gallery.light}
      type="button"
      data-preview-mode={draft.mode}
      aria-label={`Preview ${next}`}
      onClick={() => draft.setMode(next === draft.native ? undefined : next)}
    >
      <ModeIcon value={next} />
      Preview {next}
    </button>
  );
}

function SamplePanel({
  draft,
  current,
  onBack,
  back,
}: {
  draft: Draft;
  current: Selection;
  onBack: () => void;
  back: RefObject<HTMLButtonElement | null>;
}) {
  const [rail, showRail] = useState(false);
  const value = draft.showSaved ? current : draft.value;
  return (
    <aside className={gallery.preview} aria-label="Pi Roam preview">
      <div className={gallery.heading}>
        <button
          type="button"
          ref={back}
          data-preview-back=""
          className={gallery.compact}
          onClick={() => {
            showRail(false);
            onBack();
          }}
        >
          <ChevronLeftIcon />
          Themes
        </button>
        <strong className={gallery.wide}>Pi Roam preview</strong>
        <PreviewMode draft={draft} />
      </div>
      <WorkspaceSample value={value} mode={draft.mode} rail={rail} />
      <div className={gallery.summary} aria-live="polite">
        <span>
          {draft.showSaved || same(draft.value, current) ? 'Saved' : 'Draft'} · {nameOf(value)} ·{' '}
          {draft.mode}
        </span>
        {!same(draft.value, current) && (
          <button
            type="button"
            aria-pressed={draft.showSaved}
            onClick={() => draft.compare(!draft.showSaved)}
          >
            {draft.showSaved ? 'Show draft' : 'Show saved'}
          </button>
        )}
      </div>
      <button type="button" className={gallery.railButton} onClick={() => showRail(!rail)}>
        {rail ? 'Hide sidebar' : 'Show sidebar'}
      </button>
    </aside>
  );
}

export function Catalog({
  draft,
  current,
  exit,
}: {
  draft: Draft;
  current: Selection;
  exit: ReturnType<typeof useEditorExit>;
}) {
  const { preview: open, setPreview: setOpen } = exit;
  const root = useRef<HTMLDivElement>(null);
  const scroll = useRef<number | null>(null);
  function toggle(next: boolean) {
    if (next) scroll.current = editorScroll(root.current)?.scrollTop ?? 0;
    else draft.compare(false);
    setOpen(next);
  }
  useLayoutEffect(() => {
    if (scroll.current === null) return;
    const target = root.current?.querySelector<HTMLButtonElement>(
      open ? '[data-preview-back]' : '[data-preview-open]',
    );
    if (!target) return;
    const pane = editorScroll(root.current);
    if (pane) pane.scrollTop = open ? 0 : scroll.current;
    if (!open) scroll.current = null;
    target.focus({ preventScroll: true });
  }, [open]);
  return (
    <div className={gallery.container}>
      <div ref={root} className={gallery.layout} data-preview-opened={open}>
        <div className={gallery.controls}>
          <ColorMode onSelect={() => draft.setMode(undefined)} />
          <div className={gallery.heading}>
            <strong>Themes</strong>
            <button
              type="button"
              className={gallery.compact}
              data-preview-open=""
              onClick={() => toggle(true)}
            >
              Preview workspace
            </button>
          </div>
          <ThemeGallery draft={draft} />
          <Accent draft={draft} />
          <TextOptions draft={draft} current={current} />
        </div>
        <SamplePanel back={exit.back} current={current} draft={draft} onBack={() => toggle(false)} />
      </div>
    </div>
  );
}
