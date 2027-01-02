import { useMe, useMessages, ValueRow, plugin } from '@earendil-works/pi-roam/v1/web';
import { openModalRoute, useModalRouteView } from '@earendil-works/pi-roam/v1/web/kit';
import { usePreferenceReturn } from './editor-return.ts';
import { messages } from './plugin.ts';

const web = plugin('son.appearance');
export const appearancePart = web.id('personal');
export const editor = web.modalRoute('edit');

function ContrastIcon() {
  return (
    <svg
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 0 0 18Z" fill="currentColor" />
    </svg>
  );
}

export function AppearanceRow() {
  const me = useMe();
  const { t } = useMessages(messages);
  const modal = useModalRouteView();
  const { opener, remember } = usePreferenceReturn(location.href, modal.kind === 'none');
  if (me?.kind !== 'person' || !me.owner) return null;
  return (
    <ValueRow
      Icon={ContrastIcon}
      label={<span ref={opener}>{t('look')}</span>}
      value="Only you"
      data={{ 'data-personal-appearance': '' }}
      onChoose={() => {
        remember();
        openModalRoute(editor);
      }}
    />
  );
}
