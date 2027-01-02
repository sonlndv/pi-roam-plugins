import { Button } from '@earendil-works/elanor-react';
import { SessionWorkspace } from '@earendil-works/pi-roam/v1/sessions';
import { PiMark, useMessages } from '@earendil-works/pi-roam/v1/web';
import type { RailModel } from '@earendil-works/pi-roam/v1/web/coding';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {openModalRoute} from '@earendil-works/pi-roam/v1/web/kit';
import { resume, useHomeAhead } from '../resume.tsx';
import { messages } from './messages.ts';

// Pi 1.11 puts every header contribution after its private New/More pair. Insert
// our own mount first so visual, keyboard and reading order agree. Don't move,
// handle clicks on, or replace any native control. Other rail views get a
// normal contribution if they don't expose the standard actions container.
export function HomeRow({ model }: { model: RailModel }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = useState<HTMLElement>();
  const [label, setLabel] = useState<HTMLElement | null>(null);
  const facts = model.source.useFacts(model.root);
  const { locale } = useMessages(messages);
  const ahead = useHomeAhead();
  const chat = facts.kind === 'ready' && facts.value.makes.includes(SessionWorkspace.name);

  useLayoutEffect(() => {
    const actions = anchor.current?.parentElement;
    if (!actions?.hasAttribute('data-coding-rail-actions')) return;
    const mount = document.createElement('div');
    mount.dataset.sonHomeRow = '';
    actions.prepend(mount);
    setSlot(mount);
    const sync = () => setLabel(actions.querySelector<HTMLElement>('[data-coding-new-label]'));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(actions, { childList: true });
    return () => {
      observer.disconnect();
      mount.remove();
    };
  }, []);
  // Pi replaces the label's text on translation. A portal cannot safely unmount
  // a child Pi already removed; Text.remove() also works when detached.
  useLayoutEffect(() => {
    if (!chat || !label || !/^en(-|$)/i.test(locale ?? 'en')) return;
    const suffix = document.createTextNode(' chat');
    label.append(suffix);
    return () => suffix.remove();
  }, [chat, label, locale]);
  const row = (
    <Button
      data-son-home=""
      hierarchy="tertiary"
      aria-label="Pi Roam Home"
      title="Home"
      iconStart={<PiMark size={20} />}
      {...ahead}
      onClick={()=>openModalRoute(resume)}
    >
      Pi Roam
    </Button>
  );
  return (
    <>
      <span hidden ref={anchor} />
      {slot ? createPortal(row, slot) : row}
    </>
  );
}
