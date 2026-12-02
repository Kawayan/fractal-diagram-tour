import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const directory = fileURLToPath(root);
const appEntry = 'src/explorer.js';
const rasterDirectory = 'src/rendering/raster';
const entryTag = `<script type="module" src="./${appEntry}"></script>`;
const normalize = (text) => text.replace(/\r\n/g, '\n');
const read = (path) => normalize(readFileSync(new URL(path, root), 'utf8'));

async function bundle(entry, format, workerAssets, transformSource) {
  const { outputFiles: [output] } = await build({
    absWorkingDir: directory,
    entryPoints: [entry],
    bundle: true,
    format,
    target: 'es2022',
    charset: 'utf8',
    minifyWhitespace: true,
    lineLimit: 160,
    write: false,
    plugins: [{
      name: 'standalone-sources',
      setup(buildContext) {
        buildContext.onLoad({ filter: /\.js$/ }, ({ path }) => {
          const file = relative(directory, path).split(sep).join('/');
          if (file === `${rasterDirectory}/raster-worker-assets.js`) return { contents: workerAssets };
          if (transformSource && file.startsWith('src/')) {
            return { contents: transformSource(file, read(file)) };
          }
        });
      },
    }],
  });
  return output.text.trimEnd();
}

export async function buildStandalone({ transformSource } = {}) {
  const page = read('index.html').trimEnd();
  if (!page.includes(entryTag)) throw new Error('Could not find the explorer module in index.html');

  const wasm = readFileSync(new URL('native/mandelbrot.wasm', root)).toString('base64');
  const workerAssets = `export const mandelbrotWasmUrl = 'data:application/wasm;base64,${wasm}';`;
  const worker = await bundle(`${rasterDirectory}/raster-worker.js`, 'iife', workerAssets, transformSource);
  const pageAssets = `export function createRasterWorker() {
    const url = URL.createObjectURL(new Blob([${JSON.stringify(worker)}], { type: 'text/javascript' }));
    try {
      return new Worker(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }`;
  const app = await bundle(appEntry, 'esm', pageAssets, transformSource);
  const script = app.replace(/<\/script/gi, '<\\/script');
  const license = read('vendor/THREE-LICENSE.txt').trimEnd();
  return page.replace(entryTag, () => `<!-- Embedded Three.js license\n${license}\n-->\n  <script type="module">\n${script}\n</script>`) + '\n';
}

const entry = process.argv[1];
if (entry && pathToFileURL(resolve(entry)).href === import.meta.url) {
  writeFileSync(new URL('fractal-explorer.html', root), await buildStandalone());
}
