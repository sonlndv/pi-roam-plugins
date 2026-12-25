// An opaque frame cannot inherit the page's font faces. Keep font bytes local;
// no URL loader or additional CSP sources. Licenses are included by build.mjs.
import serif from '@earendil-works/elanor-fonts/files/NiphraSerif.woff2';
import vietnamese from '@earendil-works/elanor-fonts/files/NiphraSerifExtended-vietnamese.woff2';
import mono from '@earendil-works/elanor-fonts/files/NiphraMono-latin.woff2';
import sans from '@earendil-works/elanor-fonts/files/NiphraSans-latin.woff2';

import geist from './geist/Geist-Variable.woff2';
import geistMono from './geist/GeistMono-Variable.woff2';

for (const [family, bytes, weight] of [
  ['Niphra Serif', vietnamese, '400 700'], ['Niphra Serif', serif, '400 700'],
  ['Niphra Sans', sans, '200 800'], ['Niphra Mono', mono, '200 700'],
  ['Roam Geist', geist, '100 900'], ['Roam Geist Mono', geistMono, '100 900'],
]) {
  document.fonts.add(new FontFace(family, bytes, { weight }));
}
