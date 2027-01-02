import { composing } from './composing.ts';
import { moveMenuFocus } from './menu-focus.ts';

import { sectionDialogPosition, visibleSectionOrigin } from './section-dialog-position.ts';
import { RowSheet, useNarrowViewport } from '@earendil-works/pi-roam/v1/web';

import { useLayoutEffect, useRef, type ComponentType, type ReactNode } from 'react';

import styles from './sections.module.css';

export type Origin = () => HTMLElement | null | undefined;
export type Panel =
  | { kind: 'list' | 'manage' }
  | { kind: 'move' | 'destination'; chat: string }
  | { kind: 'position'; chat: string; group: string }
  | { kind: 'group'; group: string; nested?: boolean }
  | { kind: 'remove' | 'rename'; group: string }
  | { kind: 'new'; chat?: string };
type DialogProps = {
  /** Of what the title names: a chat, the list of chats or a section. */
  Icon: ComponentType;
  anchor: Origin;
  source?: string;
  step: Panel['kind'];
  loaded: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
};
const stepLabels: Record<Panel['kind'], string> = {
  list: 'Organize chats',
  manage: 'Organize sections',
  group: 'Section actions',
  remove: 'Remove section',
  rename: 'Rename section',
  new: 'New section',
  move: 'File in section',
  destination: 'Choose destination',
  position: 'Choose position',
};
/** The order in use, as in the menu for projects, so Enter on an open menu changes nothing. Else the first action. */
const firstChoice = (root: HTMLElement) =>
  root.querySelector<HTMLElement>('[role=group] [aria-pressed=true]:enabled') ??
  root.querySelector<HTMLElement>('button:enabled');
export function SectionDialog(props: DialogProps) {
  const narrow = useNarrowViewport();
  if (!narrow) return <AnchoredDialog {...props} />;
  return (
    <RowSheet
      Icon={props.Icon}
      title={props.title}
      line={stepLabels[props.step]}
      onClose={props.close}
      data={{ 'data-section-sheet': '' }}
    >
      {() => <SheetItems step={props.step} loaded={props.loaded}>{props.children}</SheetItems>}
    </RowSheet>
  );
}
function SheetItems({ step, loaded, children }: Pick<DialogProps, 'step' | 'loaded' | 'children'>) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current!;
    root.closest('[data-section-sheet]')?.scrollTo(0, 0);
    const input = root.querySelector('input');
    (input ?? firstChoice(root))?.focus({ preventScroll: true });
    input?.select();
  }, [step, loaded]);
  return (
    <div ref={ref} className={styles.menu} data-section-items="" onKeyDown={moveMenuFocus}>
      {children}
    </div>
  );
}
function AnchoredDialog({ anchor, step, loaded, close, source, children, title }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    const el = ref.current!;
    const position = () => {
      const origin = anchor() ?? null;
      const bounds = visibleSectionOrigin(origin);
      el.toggleAttribute('data-section-unanchored', !bounds);
      const p = sectionDialogPosition(
        bounds,
        window,
        { width: el.offsetWidth, height: el.offsetHeight },
        !!bounds && !!origin && getComputedStyle(origin).direction === 'rtl',
      );
      el.style.left = `${p.left}px`;
      el.style.top = `${p.top}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    window.addEventListener('resize', position);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [step, anchor]);
  // Apart from the placing: sections that arrive move the button, and an open menu stays where it is.
  useLayoutEffect(() => {
    const el = ref.current!;
    const field = el.querySelector('input');
    (field ?? firstChoice(el))?.focus({ preventScroll: true });
    field?.select();
  }, [step, loaded]);
  return (
    <dialog
      ref={ref}
      className={styles.menu}
      data-appearance-menu="chats"
      aria-label={step === 'new' ? stepLabels[step] : `${stepLabels[step]} · ${title}`}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
        }
      }}
      onKeyDown={(e) => {
        // Dismiss this menu, not the phone drawer underneath it.
        if (e.key === 'Escape' && !composing(e)) {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        moveMenuFocus(e);
      }}
    >
      {step === 'new' && source && <p className={styles.source}>From {source}</p>}
      {children}
    </dialog>
  );
}
