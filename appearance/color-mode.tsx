import { useAction } from '@earendil-works/pi-roam/v1/web';
import { Theme } from '@earendil-works/pi-roam/v1/web/chrome';
import { usePreference } from '@earendil-works/pi-roam/v1/web/preferences';
import styles from './color-mode.module.css';

// Chrome owns this preference; it is not part of the editor's unsaved palette.
export function ColorMode({ onSelect }: { onSelect?: () => void }) {
  const [mode, save, ready] = usePreference(Theme);
  const action = useAction();
  return (
    <section className={styles.scheme} aria-label="Light or dark">
      <div className={styles.heading}>
        <strong>Light or dark</strong>
        <span>Changes immediately</span>
      </div>
      <div className={styles.options} role="group" aria-label="Light or dark, saves immediately">
        {(['system', 'light', 'dark'] as const).map((value) => {
          const label = value[0].toUpperCase() + value.slice(1);
          return (
            <button
              key={value}
              type="button"
              data-mode={value}
              aria-label={`Use ${label} mode`}
              aria-pressed={ready === 'ready' && mode === value}
              disabled={action.pending || ready !== 'ready'}
              onClick={() => {
                onSelect?.();
                if (value !== mode) void action.run((ctx) => save(value, ctx));
              }}
            >
              <ModeIcon value={value} />
              {label}
            </button>
          );
        })}
      </div>
      {action.error && <span role="alert">{action.error}</span>}
    </section>
  );
}

export function ModeIcon({ value }: { value: 'system' | 'light' | 'dark' }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    >
      {value === 'system' ? (
        <path d="M2 4h20v13H2zM12 17v4M8 21h8" />
      ) : value === 'dark' ? (
        <path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </>
      )}
    </svg>
  );
}
