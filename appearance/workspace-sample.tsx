import { AddIcon, ArrowUpwardIcon, ChevronRightIcon, SearchIcon } from '@earendil-works/pi-roam/v1/web';
import type { Mode } from './draft.ts';
import { looks } from './looks.ts';
import type { Selection } from './plugin.ts';
import styles from './workspace-sample.module.css';

export function WorkspaceSample({ value, mode, rail }: { value: Selection; mode: Mode; rail: boolean }) {
  const uiText = { fontSize: `${value.uiSize / 16}rem` };

  return (
    <div
      role="img"
      data-show-rail={rail}
      className={styles.sample}
      data-son-appearance-swatch={value.palette}
      data-sample-font={value.ui}
      data-sample-code={value.code}
      data-sample-reading={value.reading}
      data-sample-syntax={value.syntax}
      data-sample-accent={value.accent}
      aria-label={`Workspace preview: ${looks[value.palette].name}`}
      style={{ colorScheme: mode, fontSize: `${value.chat / 16}rem` }}
    >
      <div className={styles.workspace} aria-hidden="true">
        <div className={styles.rail} data-workspace-rail="" style={uiText}>
          <div className={styles.brand}>
            <span className={styles.piMark} />
            <span>Pi Roam</span>
          </div>
          <div className={styles.newChat}>
            <AddIcon />
            <span>New chat</span>
          </div>
          <div className={styles.railRow}>
            <SearchIcon />
            Search
          </div>

          <div className={styles.railGroup}>
            <div className={styles.railLabel}>Projects</div>
            <div className={styles.projectRow}>
              <ChevronRightIcon />
              <span>Storefront</span>
            </div>
            <div className={styles.projectRow}>
              <ChevronRightIcon />
              <span>Design</span>
            </div>
          </div>

          <div className={styles.railGroup}>
            <div className={styles.railLabel}>Recent chats</div>
            <div className={`${styles.railRow} ${styles.current}`}>Price display</div>
            <div className={styles.railRow}>Cart layout</div>
            <div className={styles.railRow}>Order status</div>
          </div>
        </div>

        <div className={styles.thread}>
          <div className={styles.title} style={uiText}>
            Price display
          </div>
          <div className={styles.messages}>
            <p className={styles.bubble}>Why is the total off by a cent?</p>
            <p>
              <strong>Round once, after tax.</strong> I updated{' '}
              <span className={styles.file}>pricing.ts</span> so the cart and receipt show the same total.
            </p>
            <CodeSample value={value} mode={mode} />
          </div>
          <div className={styles.sampleComposer} style={uiText}>
            <span className={styles.prompt}>Ask Pi anything</span>
            <AddIcon />
            <span data-sample-send="">
              <ArrowUpwardIcon />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CodeSample({ value, mode }: { value: Selection; mode: Mode }) {
  return (
    <pre
      className={styles.codeBox}
      data-son-appearance-swatch={value.palette}
      data-sample-syntax={value.syntax}
      data-sample-code={value.code}
      style={{ colorScheme: mode }}
    >
      <code style={{ fontSize: `${value.codeSize / 16}rem` }}>
        <span data-sample-keyword="">const</span>
        {' total = price + tax;\n'}
        <span data-sample-keyword="">return</span>
        {' total.toFixed('}
        <span data-sample-number="">2</span>
        {');'}
      </code>
    </pre>
  );
}
