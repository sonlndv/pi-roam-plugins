import './fonts.js';
import { useMemo, useSyncExternalStore } from 'react';
import { compile, formatDiagnostics } from 'paseo-plugin-genui/shared/core';
import { legacySource } from './legacy-source.js';
import { needsService } from './services.js';
import { comparisons, sampleLoader } from './illustrations.js';
import { LiveUi } from 'paseo-plugin-genui/client/live-ui';
import { useReplyQueue, setQueued } from 'paseo-plugin-genui/client/reply-queue';

import { RENDERERS } from 'paseo-plugin-genui/client/render';
import { registerRenderers } from 'paseo-plugin-genui/client/node-renderer';
import { ButtonGroup } from 'paseo-plugin-genui/client/components/inputs';
import { Slider } from './slider.jsx';
import { offer } from './host.jsx';

function Chart({ props }) {
  const chart = <RENDERERS.Chart props={props} />;
  return ['radar', 'line', 'area', 'scatter'].includes(props.type)
    ? <div className={props.type === 'radar' ? 'plot-scroll radar' : 'plot-scroll'} tabIndex={0} role="region"
        aria-label={`${props.type} chart`}>{chart}</div>
    : chart;
}

function Json({ props }) {
  return <div className="json-tree"><RENDERERS.Json props={props} /></div>;
}

registerRenderers({ ...RENDERERS, Slider, Chart, Json }, ButtonGroup);

const light = { foreground:'#24262d', foregroundMuted:'#626876', surface0:'#ffffff', surface1:'#f7f8fa',
  surface2:'#e9edf2', border:'#d8dce4', accent:'#3457bb', accentForeground:'#ffffff', statusSuccess:'#087553',
  statusWarning:'#975409', statusDanger:'#ba3142' };
const dark = { foreground:'#eef0f5', foregroundMuted:'#a6adba', surface0:'#1a1c22', surface1:'#23262e',
  surface2:'#303540', border:'#414650', accent:'#9ab8ff', accentForeground:'#111827', statusSuccess:'#72d9ac',
  statusWarning:'#edbc75', statusDanger:'#ff8d98' };

async function draft(text) {
  if (!text.trim() || text.length > 32000) throw new Error('Reply must be 1–32,000 characters.');
  offer('draft', text);
}
function Queue() {
  const items = useReplyQueue('local');
  if (!items.length) return null;
  return <div className="queue">
    {items.map(item => <button key={item.id} title="Remove" onClick={() => setQueued('local', item.id, null)}>{item.text} ×</button>)}
    <button onClick={() => draft(items.map(i => i.text).join('\n\n'))}>Review reply</button>
  </div>;
}
// Edited previews (null) settle without artwork. Chat omits the sample field.
const noArtwork = async () => ({ ok: false, error: 'Sample artwork unavailable in edited previews' });

export function Card({ source, theme, sample }) {
  const loadImage = useMemo(() => sampleLoader(sample), [sample]);
  // CSS zoom changes the available layout width without resizing the iframe.
  const width = useMemo(() => matchMedia('(width < ' + (480 * theme.zoom) + 'px)'), [theme.zoom]);
  const compact = useSyncExternalStore(
    notify => {
      width.addEventListener('change', notify);
      return () => width.removeEventListener('change', notify);
    },
    () => width.matches,
  );
  const { program, diagnostics } = compile(legacySource(source));
  if (!program || needsService(program)) {
    const message = program ? 'This card needs a Paseo service. Use inline data in Pi Roam.' : formatDiagnostics(diagnostics);
    return <div role="alert"><pre>{message}</pre><pre>{source}</pre></div>;
  }
  return <>
    <div className="legacy" data-illustrated={loadImage ? "" : undefined} style={{ zoom: theme.zoom, fontSize: theme.typography.fontSize.content }}>
      {loadImage && <p>Sample illustrations, not original files or evidence. {comparisons.get(sample)}</p>}
      <LiveUi program={program} compileDiagnostics={diagnostics} source={source} theme={theme}
        platform="web" compact={compact} stateKey="card" blockKey="card" agentId={null}
        openFile={null} loadImage={sample === null ? noArtwork : loadImage} readText={null} loadAudio={null} playAudio={null}
        send={draft} footerLabel="Card drafts reset when you leave." />
    </div>
    <Queue />
  </>;
}

export function palette({ dark: isDark, colors: overrides, typography }) {
  const colors = { ...(isDark ? dark : light), ...overrides };
  const style = document.body.style;
  const scheme = isDark ? 'dark' : 'light';
  if (document.documentElement.style.colorScheme !== scheme) document.documentElement.style.colorScheme = scheme;
  style.backgroundColor = colors.surface0;
  style.setProperty('--ink', colors.foreground);
  style.setProperty('--surface', colors.surface1);
  style.setProperty('--line', colors.border);
  style.setProperty('--ui', typography.fontFamily.ui);
  style.setProperty('--mono', typography.fontFamily.mono);
  const { content = 16, code = 14 } = typography.fontSize;
  style.setProperty('--ui-size', content + 'px');
  style.setProperty('--code-size', code + 'px');

  // Paseo accepts integer base sizes up to 21px for prose and 22px for code.
  // Apply only the excess as layout zoom, backing it out of both roles first.
  const zoom = Math.max(1, content / 21, code / 22);
  const fontSize = { content: Math.round(content / zoom), code: Math.round(code / zoom) };
  return { colors, typography: { ...typography, fontSize }, zoom };
}
