// Only this build sees the Paseo sources. Pi receives a static, self-contained iframe document.
import { createHash } from 'node:crypto';
import { build } from 'esbuild';
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { serviceCalls } from './frame/services.js';

const upstream = 'node_modules/paseo-plugin-genui';
const upstreamLiveUi = await realpath(resolve(upstream, 'client/live-ui.tsx'));
await mkdir('dist', { recursive: true });
const tokens = await readFile('node_modules/@earendil-works/design-tokens/dist/pi/tokens.css', 'utf8');
const fontLicenses = await Promise.all(['serif', 'serif-extended', 'sans', 'mono'].map(name =>
  readFile(`node_modules/@earendil-works/elanor-fonts/licenses/niphra-${name}.txt`, 'utf8')));
fontLicenses.push(await readFile('frame/geist/OFL.txt', 'utf8'));
async function documentFor(entry) {
  const result = await build({
    loader: { '.woff2': 'binary' },
    entryPoints: [entry], bundle: true, write: false, minify: true,
    jsx: 'automatic', legalComments: 'inline', target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    alias: { 'react-native': resolve('frame/native.js') },
    plugins: [{
      name: 'offline-paseo-host',
      setup(build) {
        // Override the upstream assumption that previewing a reply delivered it.
        build.onResolve({ filter: /^(\.\.\/shared\/logic\/answer|\.\/reply-queue)$/ }, ({ importer }) =>
          importer === upstreamLiveUi ? { path: resolve('frame/draft-only.js') } : null);
        // No Paseo daemon, host storage, navigation, or network clients in Roam.
        build.onResolve({ filter: /^@getpaseo\/plugin\/client/ }, () => ({ path: resolve('frame/host.jsx') }));
        build.onResolve({ filter: /^\.\.?\/(loaders|web)$/ }, ({ importer }) =>
          importer.includes('/paseo-plugin-genui/client/') ? { path: resolve('frame/host.jsx') } : null);
      },
    }],
  });
  const script = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
  const template = (await readFile('frame/index.html', 'utf8'))
    .replace('<style id="react-native-stylesheet">', tag => tag + (entry === 'frame/widget.jsx' ? tokens : ''))
    .replace('</body>', () => `<!--${fontLicenses.join('\n').replaceAll('-->', '-- >')}--></body>`);
  const hash = text => "'sha256-" + createHash('sha256').update(text).digest('base64') + "'";
  const scriptHash = hash(script);
  const styleHash = hash(template.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1]);
  const html = template.replace('SCRIPT_HASH', scriptHash).replace('STYLE_HASH', styleHash)
    .replace('/* renderer */', () => script);
  return {scriptHash, styleHash, html};
}
const {scriptHash, styleHash, html} = await documentFor('frame/main.jsx');
await writeFile('dist/policy.ts', `export const scriptHash = "${scriptHash}";\nexport const styleHash = "${styleHash}";\n`);
await writeFile('dist/frame.ts', `export const frameHTML: string = ${JSON.stringify(html)};\n`);

// Offer examples that work without Paseo's file, web and project services.
const examples = {};
const serviceExample = new RegExp(`\\b(${[...serviceCalls].join('|')})\\(`);
for (const file of (await readdir(`${upstream}/gallery`)).sort()) {
  if (!file.endsWith('.ui')) continue;
  const source = (await readFile(`${upstream}/gallery/${file}`, 'utf8')).trim();
  if (serviceExample.test(source)) continue;
  examples[file.slice(0,-3)] = source;
}
await writeFile('dist/examples.ts', `export const examples: Record<string,string> = ${JSON.stringify(examples,null,2)};\n`);
console.log(`GenUI: ${Object.keys(examples).length} offline examples, ${Math.ceil(html.length/1024)} KiB frame`);

// Standalone preview of the same gallery, without a server or plugin installation.
const preview = await build({entryPoints:['preview.jsx'], bundle:true, write:false, minify:true,
  loader:{'.woff2':'dataurl'}, outdir:'dist', jsx:'automatic', target:'es2022', legalComments:'inline',
  define: { 'process.env.NODE_ENV':'"production"' }});
const asset = ext => preview.outputFiles.find(f => f.path.endsWith(ext)).text;
await writeFile('dist/preview.html', `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GenUI gallery · Pi Roam</title>
<style>${tokens}body{margin:0 auto;max-width:760px;font:var(--semantic-typography-ui-primary);background:var(--semantic-color-background-canvas);color:var(--semantic-color-text-primary)}h1{margin:24px 16px 0;font-size:22px}${asset('.css')}</style>
<h1>GenUI gallery</h1><div id="preview"></div><script>${asset('.js').replace(/<\/script/gi, '<\\/script')}</script>`);

// A Roam widget is already sandboxed and cannot nest another frame.
await writeFile('dist/widget.html', (await documentFor('frame/widget.jsx')).html);
