import './fonts.js';
import { compile, formatDiagnostics } from 'paseo-plugin-genui/shared/core';
import { legacySource } from './legacy-source.js';
import { needsService } from './services.js';
import { LiveUi } from 'paseo-plugin-genui/client/live-ui';
import { useReplyQueue, setQueued } from 'paseo-plugin-genui/client/reply-queue';

import { offer } from './host.jsx';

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
export function Card({ source, theme }) {
  const { program, diagnostics } = compile(legacySource(source));
  if (!program || needsService(program)) {
    const message = program ? 'This card needs a Paseo service. Use inline data in Pi Roam.' : formatDiagnostics(diagnostics);
    return <div role="alert"><pre>{message}</pre><pre>{source}</pre></div>;
  }
  return <><LiveUi program={program} compileDiagnostics={diagnostics} source={source} theme={theme}
    platform="web" compact={innerWidth < 480} stateKey="card" blockKey="card" agentId={null}
    openFile={null} loadImage={null} readText={null} loadAudio={null} playAudio={null}
    send={draft} footerLabel="GenUI · replies are drafts" /><Queue /></>;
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
  return { colors, typography };
}
