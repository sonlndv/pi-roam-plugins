import { RowHeading, RowNote } from '@earendil-works/pi-roam/v1/web';
import styles from './picker.module.css';

// This personal section has no authorized place or chat context. Pi owns the actual controls.
export function AiGuide() {
  return (
    <div className={styles.guide}>
      <RowHeading>One chat</RowHeading>
      <RowNote>Open the <strong>Model</strong> menu in your chat. It shows the current model. Some models also offer a thinking level.</RowNote>
      <RowHeading>New chats</RowHeading>
      <RowNote>
        Open the project’s <strong>⋯</strong> menu, then <strong>Settings</strong>, then{' '}
        <strong>Session defaults</strong>. If it is not listed, add it with <strong>New here</strong>.
      </RowNote>
      <RowNote><strong>Session defaults</strong> behind the gear are for every project that has none of its own. Existing chats keep their model.</RowNote>
      <details>
        <summary>Providers and tools</summary>
        <RowNote>
          Signing in to Pi does not connect a model provider. If no models appear, ask the Pi owner.
        </RowNote>
        <RowNote>
          <strong>Agent tools</strong> and <strong>Skills</strong> are behind the gear in the sidebar. What you see depends on your access.
        </RowNote>
        <RowNote>
          If you own this Pi, you will also find <strong>Device usage</strong> there, under <strong>This Pi</strong>.
        </RowNote>
      </details>
    </div>
  );
}
