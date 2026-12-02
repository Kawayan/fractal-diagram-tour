import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const page = read('index.html');
const entry = '  <script type="module" src="./explorer.js"></script>';
const license = read('vendor/THREE-LICENSE.txt');
const embedded = ['three-core', 'three-module'].map((id) => {
  const source = read(`vendor/${id.replace('-', '.')}.min.js`);
  return `<script type="text/plain" id="${id}">\n${source}\n</script>`;
}).join('\n');

const loader = `async function loadEmbeddedThree() {
  const moduleUrl = (source) => URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
  const core = moduleUrl(document.querySelector('#three-core').textContent);
  const main = moduleUrl(document.querySelector('#three-module').textContent.replace('./three.core.min.js', core));
  try {
    return await import(main);
  } finally {
    URL.revokeObjectURL(main);
    URL.revokeObjectURL(core);
  }
}`;

const modules = [
  'palettes.js', 'canvas-renderer.js', 'classic-view.js', 'diagram-catalog.js', 'point-exhibits.js', 'hofstadter.js', 'mandelbrot.js',
  'geometric-exhibits.js', 'menger.js', 'classic-renderer.js', 'shared-view.js', 'recording.js', 'camera-motion.js', 'exhibit-controls.js', 'explorer.js',
].map((path) => read(path)
  .replace(/^import .+;\n/gm, '')
  .replace(/^export /gm, '')
  .replace("await import('./vendor/three.module.min.js')", 'await loadEmbeddedThree()')
  .replace("new URL('./native/mandelbrot.wasm', import.meta.url).href", () =>
    JSON.stringify(`data:application/wasm;base64,${readFileSync(new URL('native/mandelbrot.wasm', root)).toString('base64')}`))
  .trimStart());

if (!page.includes(entry)) throw new Error('Could not find the explorer module in index.html');
const script = `<script type="module">\n${[loader, ...modules].join('\n\n')}\n</script>`;
const standalone = page.replace(entry, () => `<!-- Embedded Three.js license\n${license}\n\n-->\n${embedded}\n${script}`);
writeFileSync(new URL('fractal-explorer.html', root), `${standalone}\n`);
