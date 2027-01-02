import { useSheet } from '@earendil-works/pi-roam/v1/web';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import styles from './picker.module.css';

/** Leaves the editor once the person has agreed to lose their edits. */
export type ExitRequest = RefObject<(() => void) | null>;

export function useEditorExit(
  request: ExitRequest,
  dirty: boolean,
  shown: boolean,
  trying: boolean,
  close: () => void,
) {
  const [confirm, setConfirm] = useState(false);
  const [preview, setPreview] = useState(false);
  const { open, close: release, isOpen } = useSheet();
  const back = useRef<HTMLButtonElement>(null);
  const ended = useRef<(() => void) | null>(null);
  const protect = !trying && (dirty || (shown && preview));
  useLayoutEffect(() => {
    if (!dirty && confirm) setConfirm(false);
    if (trying) return;
    const ask = () => {
      if (confirm) setConfirm(false);
      else if (preview && back.current?.checkVisibility()) back.current.click();
      else if (dirty) setConfirm(true);
      else close();
    };
    request.current = ask;
    ended.current = protect && isOpen('appearance-draft') ? ask : null;
    return () => {
      request.current = null;
      ended.current = null;
    };
  });
  useLayoutEffect(() => {
    if (trying) return;
    if (!protect) release();
    else if (!isOpen('appearance-draft')) open('appearance-draft', { ended: () => ended.current?.() });
  }, [protect, trying, preview, confirm, open, release, isOpen]);
  return { preview, setPreview, back, confirm: confirm && dirty, keep: () => setConfirm(false), discard: close };
}

export function DiscardPrompt({ keep, discard }: { keep: () => void; discard: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.discard}
      aria-label="Discard changes?"
      onCancel={(event) => {
        event.preventDefault();
        keep();
      }}
    >
      <strong>Discard appearance changes?</strong>
      <p>Light or dark and device scale stay as they are.</p>
      <div className={styles.actions}>
        <button className={styles.button} type="button" onClick={keep}>
          Keep editing
        </button>
        <button className={styles.button} type="button" onClick={discard}>
          Discard changes
        </button>
      </div>
    </dialog>
  );
}
