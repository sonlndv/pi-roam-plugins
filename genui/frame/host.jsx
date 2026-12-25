// The small slice of Paseo's client API used by LiveUi, inside an opaque sandbox.
export { TextInput, ScrollView } from 'react-native-web';
export { webPlot } from 'paseo-plugin-genui/client/web';

const storage = new Map();
export const clearStorage = () => storage.clear();
export const readStorage = key => storage.get(key) ?? null;
export const writeStorage = (key, value) => storage.set(key, value);
export const subscribeHostSettingsWeb = () => () => {};

const offline = { ok: false, off: true, error: 'This card needs a Paseo service. Use inline data in Pi Roam.' };
const unavailable = async () => ({ ...offline, message: offline.error });
const project = { changes: unavailable, patches: unavailable, commits: unavailable, pullRequest: unavailable,
  threads: unavailable, environments: unavailable, environment: unavailable };
export const useProjectRpc = () => project;
export const useMapTileLoader = () => unavailable;
export const useGeocodePlace = () => unavailable;
export const useImageSearch = () => offline;

let timer;
function notice(message) {
  const el = document.getElementById('notice');
  clearTimeout(timer);
  el.textContent = message;
  timer = setTimeout(() => el.textContent = '', 2400);
}
const toast = { show: message => notice(/copied/i.test(message) ? 'Text ready to copy' : message), error: notice };
export const useToast = () => toast;
export let offer = (kind, text) => parent.postMessage({ kind, text }, '*');
export function previewLocally(handler) { offer = handler; }
export const copyText = async text => offer('copy', text);
export const openExternalUrl = async text => offer('link', text);
export function ExternalLink({ href, children }) {
  return <button type="button" onClick={() => openExternalUrl(href)}>{children}</button>;
}
const icons = { Check:'✓', X:'×', ChevronDown:'⌄', ChevronRight:'›', ChevronLeft:'‹', ChevronUp:'⌃',
  Copy:'⧉', Code:'‹›', Play:'▶', Pause:'Ⅱ', Star:'★', Plus:'+', Minus:'−', MessageSquare:'✎',
  ArrowRight:'→', ArrowLeft:'←', RotateCcw:'↺', FileText:'▤', Maximize2:'⤢', Pencil:'✎', Trash2:'×' };
export function Icon({ name, size, color }) {
  return <span title={name} aria-hidden="true" style={{ fontSize:size, color }}>{icons[name] ?? '◆'}</span>;
}
export function Modal({ open, children, onOpenChange }) {
  return open ? <div><button onClick={() => onOpenChange(false)}>Close</button>{children}</div> : null;
}
Modal.Content = ({ children }) => children;

// These imports belong to other entry points in live-ui.tsx that esbuild removes.
function unsupported() { throw new Error('Unavailable outside Paseo'); }
export { unsupported as useAgent, unsupported as usePaseo, unsupported as useRevealedText,
  unsupported as Markdown, unsupported as useAudioLoader, unsupported as useImageLoader,
  unsupported as useLoadedData, unsupported as useTextLoader, unsupported as canRenderWebIframe,
  unsupported as mountSandboxedAppIframe, unsupported as openWorkspaceFile };
