import { useMessages } from '@earendil-works/pi-roam/v1/web';
import { messages as chromeMessages } from '@earendil-works/pi-roam/v1/web/chrome';
import type { MouseEvent } from 'react';
import { CodeSample } from './workspace-sample.tsx';
import { labels } from './looks.ts';
import {
  defaults,
  limits,
  MONO_CHOICES,
  UI_CHOICES,
  READING_FONTS,
  SYNTAX,
  type Selection,
} from './plugin.ts';
import type { Draft } from './draft.ts';
import styles from './picker.module.css';

function Field<T extends string>({
  title,
  value,
  options,
  label,
  onChange,
}: {
  title: string;
  value: T;
  options: readonly T[];
  label: (item: T) => string;
  onChange: (item: T) => void;
}) {
  return (
    <select
      aria-label={title}
      value={value}
      onChange={(e) => {
        const next = options.find((item) => item === e.target.value);
        if (next) onChange(next);
      }}
    >
      {options.map((item) => (
        <option key={item} value={item}>
          {label(item)}
        </option>
      ))}
    </select>
  );
}

const sizeNames = { chat: 'Chat', uiSize: 'Interface', codeSize: 'Code' };
const sizeKeys = ['chat', 'uiSize', 'codeSize'] as const;

export function SizeStep({
  draft,
  current,
  size,
  comparing = false,
  pending = false,
  onSize,
}: {
  draft: Draft;
  current: Selection;
  size: keyof typeof sizeNames;
  comparing?: boolean;
  pending?: boolean;
  onSize?: (key: keyof typeof sizeNames) => void;
}) {
  const name = sizeNames[size];
  const { min, max } = limits[size];
  const value = comparing ? current[size] : draft.sizes[size];
  const locked = comparing || pending;
  const adjust = (amount: number) =>
    draft.resize((previous) => ({
      ...previous,
      [size]: Math.max(min, Math.min(max, previous[size] + amount)),
    }));
  return (
    <div className={styles.step} role="group" aria-label={`${name} size`}>
      <div className={styles.reading}>
        {onSize ? (
          <select
            className={styles.sizePicker}
            aria-label="Text to resize"
            value={size}
            disabled={locked}
            onChange={(event) => {
              const next = sizeKeys.find((key) => key === event.currentTarget.value);
              if (next) onSize(next);
            }}
          >
            {sizeKeys.map((key) => (
              <option key={key} value={key}>
                {sizeNames[key]}
              </option>
            ))}
          </select>
        ) : (
          <span>{size === 'chat' ? 'Chat size' : name}</span>
        )}
        <output aria-label={`${name} size`} data-changed={current[size] !== value}>
          {value} px
        </output>
      </div>
      <div className={styles.arrows}>
        <button
          type="button"
          aria-label={`Decrease ${name} size`}
          disabled={locked || value <= min}
          onClick={() => adjust(-1)}
        >
          −
        </button>
        <button
          type="button"
          aria-label={`Increase ${name} size`}
          disabled={locked || value >= max}
          onClick={() => adjust(1)}
        >
          +
        </button>
      </div>
    </div>
  );
}

const groups = [
  { name: 'Interface', hint: 'Sidebar and controls', field: 'ui', size: 'uiSize' },
  { name: 'Chat', hint: 'Replies and Markdown', field: 'reading', size: 'chat' },
  { name: 'Code', hint: 'Code blocks in chat', field: 'code', size: 'codeSize' },
] as const;

function FontField({ draft, field }: { draft: Draft; field: (typeof groups)[number]['field'] }) {
  const { value, change } = draft;
  switch (field) {
    case 'ui':
      return (
        <Field
          title="Interface font"
          value={value.ui}
          options={UI_CHOICES}
          label={(key) => labels.ui[key]}
          onChange={(ui) => change({ ui })}
        />
      );
    case 'reading':
      return (
        <Field
          title="Reading font"
          value={value.reading}
          options={READING_FONTS}
          label={(key) => labels.reading[key]}
          onChange={(reading) => change({ reading })}
        />
      );
    case 'code':
      return (
        <Field
          title="Code font"
          value={value.code}
          options={MONO_CHOICES}
          label={(key) => labels.code[key]}
          onChange={(code) => change({ code })}
        />
      );
  }
}

// A pressed Reset goes away or turns off. Keep the keyboard in the same place.
const focusSelect = (area?: Element | null) => area?.querySelector('select')?.focus({ preventScroll: true });

export function TextOptions({ draft, current }: { draft: Draft; current: Selection }) {
  const { t } = useMessages(chromeMessages);
  const { value } = draft;
  const changed = ({ field, size }: (typeof groups)[number]) =>
    value[field] !== 'default' || value[size] !== defaults[size];
  return (
    <div className={styles.sizes}>
      <div className={styles.sizeHeader}>
        <strong>Typography</strong>
        <button
          type="button"
          className={styles.button}
          disabled={!groups.some(changed)}
          onClick={(event) => {
            focusSelect(event.currentTarget.parentElement?.nextElementSibling);
            draft.resetTypography();
          }}
        >
          Reset typography
        </button>
      </div>
      <div className={styles.typeRows}>
        {groups.map((group) => {
          const { name, field, size, hint } = group;
          const reset = (event: MouseEvent<HTMLButtonElement>) => {
            focusSelect(event.currentTarget.closest('section'));
            draft.change(field === 'code' ? { code: 'default', syntax: 'default' } : { [field]: 'default' });
            draft.resize((previous) => ({ ...previous, [size]: defaults[size] }));
          };
          return (
            <section className={styles.fields} key={field} aria-label={name}>
              <div className={styles.role}>
                <span>
                  {name}
                  <small>
                    {value[field] === 'calibri' ? 'Local only. Falls back to Niphra Sans.' : hint}
                  </small>
                </span>
                {(changed(group) || (field === 'code' && value.syntax !== 'default')) && (
                  <button type="button" aria-label={`Reset ${name.toLowerCase()}`} onClick={reset}>
                    Reset
                  </button>
                )}
              </div>
              <FontField draft={draft} field={field} />
              <SizeStep draft={draft} current={current} size={size} />
            </section>
          );
        })}
      </div>
      <div className={styles.sizeHeader}>
        <strong>Syntax highlighting</strong>
      </div>
      <div className={styles.typeRows}>
        <div className={styles.syntax}>
          <span>
            Code colors<small>Chat code blocks only</small>
          </span>
          <Field
            title="Syntax highlighting"
            value={value.syntax}
            options={SYNTAX}
            label={(key) => labels.syntax[key]}
            onChange={(syntax) => draft.change({ syntax })}
          />
        </div>
        <CodeSample value={value} mode={draft.mode} />
      </div>
      <details className={styles.deviceSize}>
        <summary>Only on this device</summary>
        To scale everything here without changing your other devices, open Search Pi and choose
        {' “'}
        {t('textBigger')}” or “{t('textSmaller')}”. Choose “{t('textReset')}” to reset.
      </details>
    </div>
  );
}
