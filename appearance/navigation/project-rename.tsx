import { Input } from '@earendil-works/elanor-react';
import { NAME_MAX, type Context } from '@earendil-works/pi-roam/v1';
import { ErrorLine, useAction } from '@earendil-works/pi-roam/v1/web';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { composing } from './composing.ts';
import styles from './project-rename.module.css';

type Props = {
  original: HTMLButtonElement;
  name: string;
  rename: (name: string, ctx: Context) => Promise<unknown>;
  close: () => void;
};

export function ProjectRename({ original, name, rename, close }: Props) {
  const line = original.closest('[data-coding-item-of="place"]')?.firstElementChild;
  const link = line?.querySelector<HTMLAnchorElement>(':scope > a[data-coding-row]');
  const [initial] = useState(name);
  const [draft, edit] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  const action = useAction();
  const [refused, setRefused] = useState<string>();
  const ending = useRef(false);
  const errorId = useId();
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);

  if (!line || !link) return null;
  const conflict = name !== initial && !action.pending;
  const error = conflict ? 'Project renamed elsewhere. Press Escape and reopen Rename.' : refused;
  async function finish(reason: 'cancel' | 'enter' | 'blur') {
    if (ending.current || (reason === 'blur' && error)) return;
    const next = draft.trim();
    const save = reason !== 'cancel' && next !== '' && next !== initial.trim();
    if (save && conflict) return;
    ending.current = true;
    if (save) {
      const result = await action.run((ctx) => rename(next, ctx));
      if (result.kind !== 'done') {
        ending.current = false;
        if (result.kind === 'failed') setRefused(result.error);
        return;
      }
    }
    const restore = reason !== 'blur' && document.activeElement === input.current;
    close();
    if (restore)
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) link?.focus({ preventScroll: true });
      });
  }

  return createPortal(
    <div className={styles.rename}>
      <Input
        ref={input}
        className={styles.name}
        data-workspace-rename=""
        aria-label="Project name"
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        autoComplete="off"
        maxLength={NAME_MAX}
        readOnly={action.pending}
        value={draft}
        onValueChange={(value) => {
          edit(value);
          setRefused(undefined);
        }}
        onBlur={() => void finish('blur')}
        onKeyDown={(event) => {
          if (
            composing(event) ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey
          )
            return;
          if (event.key !== 'Enter' && event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          void finish(event.key === 'Enter' ? 'enter' : 'cancel');
        }}
      />
      {error && (
        <div id={errorId}>
          <ErrorLine text={error} />
        </div>
      )}
    </div>,
    line,
  );
}
