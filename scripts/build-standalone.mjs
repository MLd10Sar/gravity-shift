// Builds one self-contained HTML file (game code inlined; Three.js from the jsDelivr CDN via an import map).
// Usage: node scripts/build-standalone.mjs [path/to/esbuild]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { build } = await import(process.argv[2] ?? 'esbuild');
const THREE_VERSION = '0.170.0';

const out = await build({
  entryPoints: [resolve(root, 'src/main.ts')],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2020',
  external: ['three', 'three/addons/*'],
  legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(resolve(root, 'index.html'), 'utf8')
  .replace('<script type="module" src="/src/main.ts"></script>',
    `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@${THREE_VERSION}/examples/jsm/"}}</script>\n  <script type="module">${js}</script>`);
mkdirSync(resolve(root, 'dist-standalone'), { recursive: true });
writeFileSync(resolve(root, 'dist-standalone/gravity-shift.html'), html);
console.log(`dist-standalone/gravity-shift.html  ${(html.length / 1024).toFixed(1)} KB`);
