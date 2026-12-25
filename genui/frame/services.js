// The gallery filters trusted example files at build time. For user input,
// inspect compiled calls instead, so text like "Image(...)" stays ordinary text.
export const serviceCalls = new Set([
  'Load', 'Snippet', 'Image', 'File', 'Gallery', 'Hotspots', 'ImageSearch', 'Map',
  'Changes', 'Commits', 'Threads', 'Environments', 'PullRequest',
]);

export function needsService(node) {
  if (!node || typeof node !== 'object') return false;
  if (node.type === 'call' && serviceCalls.has(node.name)) return true;
  // Named declarations live in a Map; states and roots are arrays.
  return (node instanceof Map ? [...node.values()] : Object.values(node)).some(needsService);
}
