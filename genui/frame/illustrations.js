const panel = (title, value, fraction, dark = false) => `
  <rect width="320" height="180" fill="${dark ? '#213543' : '#f5f2e9'}"/>
  <g fill="${dark ? '#fbfaf5' : '#213543'}" font-family="sans-serif">
    <text x="26" y="45" font-size="20">${title}</text>
    <text x="26" y="100" font-size="35" font-weight="bold">${value}</text>
  </g>
  <path d="M26 138h268" stroke="#99a7a9" stroke-width="10"/>
  <path d="M26 138h${Math.round(268 * fraction)}" stroke="#289675" stroke-width="10"/>`;
const original = '12 jobs';
const changed = '11 jobs';
const approved = panel('Queue status', original, 12 / 16);
const before = 'data/compare/status-before.png';
const after = 'data/compare/status-after.png';
const comparison = { [before]: approved, [after]: panel('Queue status', changed, 11 / 16) };

export const comparisons = new Map([
  ['Compare', `Approved render: ${original}. This build: ${changed}.`],
  ['Compare-three', `Approved: ${original}. Regression: ${changed}. Fixed: ${original}.`],
  ['Compare-conditions', `Light and dark: ${original}.`],
]);

const hills = `<path d="M0 85 Q90 35 320 157V180H0Z" fill="#437566"/>
  <path d="M0 180 Q215 74 320 95V180Z" fill="#a3bb63"/>`;
const blooms = `<g fill="#ffeaba" stroke="#ffeaba" stroke-width="3">
  <path d="M20 180l18 -54M94 180l-5 -40M231 180l17 -55M292 180l-20 -32"/>
  <circle cx="38" cy="126" r="10"/><circle cx="89" cy="140" r="8"/>
  <circle cx="248" cy="125" r="12"/><circle cx="272" cy="148" r="7"/></g>`;
const sky = `<rect width="320" height="180" fill="#99cde3"/><circle cx="227" cy="52" r="29" fill="#fff4ce"/>`;

const samples = new Map([
  ['Compare', comparison],
  ['Compare-conditions', { [before]: approved, 'data/compare/status-dark-2x.png': panel('Queue status', original, 12 / 16, true) }],
  ['Compare-three', { ...comparison, 'data/compare/status-rerender.png': approved }],
  ['Acceptance-evidence', {
    'data/acceptance/shots/gate-light.png': panel('Desktop gate', '4 of 7 proven', 4 / 7),
    'data/acceptance/shots/gate-phone-dark.png': panel('Phone gate', '4 of 7 proven', 4 / 7, true),
  }],
  ['Provenance-deploy', {
    'data/provenance/live-home.jpg': `<rect width="320" height="180" fill="#122f47"/>
      <circle cx="225" cy="85" r="48" fill="#efa265"/><ellipse cx="225" cy="85" rx="91" ry="15" fill="none" stroke="#ffdcc0" stroke-width="4" transform="rotate(-32 225 85)"/>
      <text x="23" y="62" font-size="31" fill="white">Orbit</text>`,
  }],
  ['Entity', {
    'images/u-lock.svg': `<path d="M112 136V75a48 48 0 0 1 96 0v61" fill="none" stroke="#596570" stroke-width="20"/>
      <rect x="85" y="122" width="150" height="35" rx="8" fill="#e57830"/>`,
    'images/front-light.svg': `<rect x="75" y="45" width="170" height="90" rx="36" fill="#526372"/>
      <circle cx="201" cy="90" r="37" fill="#acd3d7"/><circle cx="201" cy="90" r="26" fill="#fffaca"/>`,
    'images/bell.svg': `<path d="M160 70l85 58" stroke="#526372" stroke-width="16"/>
      <circle cx="153" cy="87" r="68" fill="#cd8736"/><circle cx="139" cy="70" r="45" fill="#efbf60"/>`,
  }],
  ['Entity-list', {
    'images/golden-hour.webp': sky + hills + `<path d="M125 146l30 -54 53 54Z" fill="#dd662a"/><path d="M155 92l-30 54h46Z" fill="#ffd378"/>`,
  }],
  ['OptionCards', {
    'images/option-sky.webp': sky,
    'images/option-hilltop.webp': sky + hills,
    'images/option-meadow.webp': sky + hills + blooms,
    'images/option-flowers.webp': sky + hills + `<g transform="translate(-59 -150) scale(2)">${blooms}</g>`,
  }],
]);

export function sampleLoader(key) {
  const images = samples.get(key);
  if (!images) return null;
  return async src => {
    if (!Object.hasOwn(images, src)) return { ok: false, error: 'No sample illustration' };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">${images[src]}</svg>`;
    return { ok: true, url: `data:image/svg+xml;base64,${btoa(svg)}`, width: 320, height: 180 };
  };
}
