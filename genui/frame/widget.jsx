// Preview for a session widget. No composer bridge, pi.send or shared state.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { clearQueue } from 'paseo-plugin-genui/client/reply-queue';
import { examples } from '../dist/examples.ts';
import { clearStorage, previewLocally } from './host.jsx';
import { Card, palette } from './renderer.jsx';

import { readTheme, watchTheme } from '../theme.ts';
import { useEffect } from 'react';
const field = { background:'var(--surface)', color:'inherit', border:'1px solid var(--line)', padding:8, borderRadius:6 };
const names = ['Choice', 'Chart', 'Plan', 'Diagram', 'Form', 'Decision', 'Other'];
function Gallery() {
  const [theme, setTheme] = useState(() => palette(readTheme(document.body)));
  useEffect(() => watchTheme(() => setTheme(palette(readTheme(document.body)))), []);
  const [name, choose] = useState('Choice');
  const [draft, edit] = useState(examples.Choice);
  const [card, show] = useState({ source: draft, sample: name, id: 1 });
  const [result, setResult] = useState('');
  previewLocally((kind, text) => setResult((kind === 'draft' ? 'Reply preview · not sent\n' : '') + text));
  function run(source, sample) {
    clearQueue('local');
    clearStorage();
    setResult('');
    show({ source, sample, id: card.id + 1 });
  }
  function runDraft() {
    run(draft, draft === card.source ? card.sample : null);
  }
  return <main style={{ maxWidth:740, margin:'0 auto', padding:16 }}>
    <h1 style={{ fontSize:20, margin:'0 0 6px' }}>GenUI gallery</h1>
    <p style={{ margin:'0 0 16px', lineHeight:1.5 }}>Try a card or edit its source. Replies stay in this preview.</p>
    <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:12 }}>
      <select style={field} aria-label="Example" value={name} onChange={event => {
        const next = event.target.value;
        choose(next); edit(examples[next]); run(examples[next], next);
      }}>
        <optgroup label="Start here">{names.map(key => <option key={key}>{key}</option>)}</optgroup>
        <optgroup label="More examples">{Object.keys(examples).filter(key => !names.includes(key)).map(key => <option key={key}>{key}</option>)}</optgroup>
      </select>
      <button onClick={runDraft}>{draft === card.source ? 'Restart' : 'Run'}</button>
      <span>{Object.keys(examples).length} examples</span>
    </div>
    <Card key={card.id} source={card.source} sample={card.sample} theme={theme} />
    {result && <pre style={field}>{result}</pre>}
    <details style={{ marginTop:14 }}><summary style={{ cursor:'pointer' }}>Edit in playground</summary>
      <textarea rows={11} style={{ ...field, boxSizing:'border-box', width:'100%', marginBlock:10 }} aria-label="GenUI source" spellCheck={false} value={draft} onChange={e => edit(e.target.value)} />
      <button onClick={runDraft}>Run changes</button>
    </details>
  </main>;
}
createRoot(document.getElementById('root')).render(<Gallery />);
