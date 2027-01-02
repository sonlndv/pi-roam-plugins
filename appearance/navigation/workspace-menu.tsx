import { FolderIcon, Popover, RowSheet, useNarrowViewport, usePopup } from '@earendil-works/pi-roam/v1/web';
import {
  cloneElement,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import styles from './tags.module.css';

// Keep the active presentation across rotation. Only one overlay owns Back.
export function useWorkspaceMenu() {
  const popup = usePopup();
  const narrow = useNarrowViewport();
  const [sheet, setSheet] = useState(false);
  const phone = sheet || (narrow && !popup.open);
  return { popup, phone, open: sheet || popup.open, show: phone ? setSheet : popup.onOpenChange };
}

type Close = (next?: () => void) => void;
type Props = {
  menu: ReturnType<typeof useWorkspaceMenu>;
  button: ReactElement<ButtonHTMLAttributes<HTMLButtonElement>>;
  onKeyDown: KeyboardEventHandler<HTMLDivElement>;
  initialFocus: false | RefObject<HTMLButtonElement | null>;
  restore: () => HTMLElement | false;
  children: (close: Close) => ReactNode;
};

export function WorkspaceMenu({ menu, button, onKeyDown, initialFocus, restore, children }: Props) {
  const next = useRef<(() => void) | undefined>(undefined);
  if (menu.phone)
    return (
      <>
        {cloneElement(button, {
          'aria-haspopup': 'dialog',
          'aria-expanded': menu.open,
          onClick: () => menu.show(true),
        })}
        {menu.open && (
          <RowSheet
            Icon={FolderIcon}
            title="Projects"
            line="Organize projects"
            data={{ 'data-workspace-sheet': '' }}
            onClose={() => {
              menu.show(false);
              const handoff = next.current;
              next.current = undefined;
              // The closing sheet gives the focus back to its button. What opens next takes it after that.
              if (handoff) requestAnimationFrame(handoff);
            }}
          >
            {({ close }) => (
              <div data-workspace-options="" className={styles.phoneMenu} onKeyDown={onKeyDown}>
                {children((after) => {
                  next.current = after;
                  close();
                })}
              </div>
            )}
          </RowSheet>
        )}
      </>
    );
  return (
    <Popover.Root popup={menu.popup}>
      <Popover.Trigger render={button} />
      <Popover.Portal>
        <Popover.Positioner align="end" sideOffset={4}>
          <Popover.Popup
            className={styles.menu}
            data-appearance-menu="projects"
            aria-label="Organize Projects"
            initialFocus={initialFocus}
            finalFocus={restore}
            onKeyDown={onKeyDown}
          >
            {children((after) => {
              menu.show(false);
              after?.();
            })}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
