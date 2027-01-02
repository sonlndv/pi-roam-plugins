import type { SessionId } from '@earendil-works/pi-roam/v1';
import { ThisDevice } from '@earendil-works/pi-roam/v1/environments';
import { useThings } from '@earendil-works/pi-roam/v1/web';
import { useMachines } from '@earendil-works/pi-roam/v1/web/environments';
import { useConversationLocation } from '@earendil-works/pi-roam/v1/web/sessions';
import type { ComposerButtonProps } from '@earendil-works/pi-roam/v1/web/transcript';
import { useLayoutEffect, useRef } from 'react';
import { hostLabel } from './host-label.ts';

type Where = ComposerButtonProps['where'];

export function ComposerHost({ where }: ComposerButtonProps) {
  return where.session ? <SessionHost session={where.session} conversation={where.conversation} /> : null;
}

function SessionHost({ session, conversation }: { session: SessionId; conversation: Where['conversation'] }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const location = useConversationLocation(session, conversation);
  const machines = useMachines(session);
  const device = useThings(session, { kind: ThisDevice });
  const name =
    location.kind === 'ready' && machines.kind === 'ready' && device.kind === 'ready'
      ? hostLabel(location.chosen?.machine, device.rows[0]?.thing, machines.rows)
      : undefined;

  useLayoutEffect(() => {
    const panel = anchor.current?.closest('[data-composer-below]')?.previousElementSibling;
    const footer = panel?.querySelector<HTMLElement>('[data-composer-footer]');
    if (!footer || !name) return;
    footer.style.setProperty('--son-host', `"${CSS.escape(name)}"`);
    footer.setAttribute('data-son-host', '');
    return () => {
      footer.removeAttribute('data-son-host');
      footer.style.removeProperty('--son-host');
    };
  }, [session, conversation, name]);
  return <span hidden data-son-layout="" ref={anchor} />;
}
