import { createRoot } from 'react-dom/client';
import { Card, palette } from './renderer.jsx';

const container = document.getElementById('root');
const root = createRoot(container);
let card;
window.addEventListener('message', event => {
  if (event.source !== parent) return;
  const data = event.data;
  if (data?.kind === 'show' && !card && typeof data.source === 'string') {
    card = { source: data.source, sample: data.sample };
  } else if (data?.kind !== 'theme' || !card) return;
  // Same React tree: choices, notes and queued replies survive a theme switch.
  root.render(<Card {...card} theme={palette(data.theme)} />);
});
new ResizeObserver(() => {
  const height = Math.ceil(container.getBoundingClientRect().height);
  if (height > 0) parent.postMessage({ kind:'height', height }, '*');
}).observe(container);
