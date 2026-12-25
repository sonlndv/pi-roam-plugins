import { createRoot } from 'react-dom/client';
import { Card, palette } from './renderer.jsx';

const container = document.getElementById('root');
const root = createRoot(container);
let source;
let theme;
function draw() {
  if (source !== undefined) root.render(<Card source={source} theme={theme} />);
}
window.addEventListener('message', event => {
  if (event.source !== parent) return;
  const data = event.data;
  if (data?.kind === 'show' && source === undefined) source = data.source;
  else if (data?.kind !== 'theme' || source === undefined) return;
  theme = palette(data.theme);
  draw(); // Same React tree: choices, notes and queued replies survive a theme switch.
});
matchMedia('(width < 480px)').addEventListener('change', draw);
new ResizeObserver(() => {
  const height = Math.ceil(container.getBoundingClientRect().height);
  if (height > 0) parent.postMessage({ kind:'height', height }, '*');
}).observe(container);
