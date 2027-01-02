import type { Selection } from './plugin.ts';
import { stock } from './looks.ts';

const sizes = { chat: '--son-chat', uiSize: '--son-ui-size', codeSize: '--son-code-size' } as const;

export function paint(root: HTMLElement, value: Selection) {
  const attributes = ['data-son-appearance'];
  const properties: string[] = [];
  root.setAttribute('data-son-appearance', '');
  const mark = (key: string, choice = '') => {
    const name = `data-son-appearance-${key}`;
    root.setAttribute(name, choice);
    attributes.push(name);
  };
  for (const key of ['palette', 'accent', 'ui', 'reading', 'code', 'syntax'] as const) {
    if (value[key] !== stock[key]) mark(key, value[key]);
  }
  if (value.ui !== stock.ui || value.uiSize !== stock.uiSize) mark('interface');
  if (value.code !== stock.code || value.codeSize !== stock.codeSize) mark('monospace');
  const text = value.ui !== stock.ui || value.reading !== stock.reading || value.chat !== stock.chat;
  if (text) mark('text');
  for (const key of ['chat', 'uiSize', 'codeSize'] as const) {
    if (key === 'chat' ? !text : value[key] === stock[key]) continue;
    root.style.setProperty(sizes[key], `${value[key] / 16}rem`);
    properties.push(sizes[key]);
    if (key !== 'chat') mark(key.toLowerCase());
  }
  return () => {
    for (const name of attributes) root.removeAttribute(name);
    for (const name of properties) root.style.removeProperty(name);
  };
}
