import type { ComposerButtonProps } from '@earendil-works/pi-roam/v1/web/transcript';
import { useLayoutEffect, useRef } from 'react';

const FIELD = 'textarea, [contenteditable=true], input:not([type=radio], [type=checkbox], [type=button], [type=range])';
/** Less than any keyboard, more than a browser's own bars, which also come and go. */
const KEYBOARD = 140;
/** A press on the card's own button takes the focus away first. Nothing may move before that press has landed. */
const LINGER = 300;

/** True when the page is that much shorter than it has been at this width. */
function keyboardWatch() {
  let width = 0;
  let tallest = 0;
  return () => {
    const view = window.visualViewport;
    const height = view ? view.height * view.scale : window.innerHeight;
    if (window.innerWidth !== width) {
      width = window.innerWidth;
      tallest = 0;
    }
    tallest = Math.max(tallest, height);
    return tallest - height >= KEYBOARD;
  };
}
const keyboardUp = keyboardWatch();

/**
 * Pi clears the room around its message box while the keyboard is up, but only for the box itself. A question card in
 * the chat has a text field too. This marks the chat while someone types there, and conversation.css makes the room.
 */
export function CardTyping({ where }: ComposerButtonProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const chat = anchor.current?.closest<HTMLElement>('[data-coding-strip-body], [data-pane="transcript"]');
    if (!chat) return;
    const events = new AbortController();
    const { signal } = events;
    const view = window.visualViewport ?? window;
    let timer = 0;
    const check = () => {
      const up = keyboardUp();
      const field = document.activeElement;
      const typing = up && !!field?.matches(FIELD) && !!field.closest('[data-transcript-scroller]') && chat.contains(field);
      window.clearTimeout(timer);
      if (typing === chat.hasAttribute('data-son-card-typing')) return;
      if (typing) chat.setAttribute('data-son-card-typing', '');
      else timer = window.setTimeout(() => chat.removeAttribute('data-son-card-typing'), LINGER);
    };
    check();
    view.addEventListener('resize', check, { signal });
    chat.addEventListener('focusin', check, { signal });
    // The next field has the focus only after this event.
    chat.addEventListener('focusout', () => queueMicrotask(check), { signal });
    return () => {
      events.abort();
      window.clearTimeout(timer);
      chat.removeAttribute('data-son-card-typing');
    };
  }, [where.session]);
  return where.session ? <span hidden data-son-layout="" ref={anchor} /> : null;
}
