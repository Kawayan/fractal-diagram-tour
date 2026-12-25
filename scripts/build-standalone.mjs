// Puts the whole page into one file, fractal-explorer.html, that also works offline and from
// a disk. It writes the list of modules to load ahead into index.html as well.
//
//   node scripts/build-standalone.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const directory = fileURLToPath(root);
const appEntry = 'src/explorer.js';
const rasterDirectory = 'src/rendering/raster';
const workerEntry = `${rasterDirectory}/raster-worker.js`;
const normalize = (text) => text.replace(/\r\n/g, '\n');
const read = (path) => normalize(readFileSync(new URL(path, root), 'utf8'));
const dataUrl = (path, type) => `data:${type};base64,${(path.endsWith('.svg') ? Buffer.from(read(path)) : readFileSync(new URL(path, root))).toString('base64')}`;

// Replaces a text that has to be there exactly once.
function swap(text, old, next) {
  const parts = text.split(old);
  if (parts.length !== 2) throw new Error(`Expected once, found ${parts.length - 1} times: ${old}`);
  return parts.join(next);
}

// Bundles a module with all that it imports. `replacements` maps paths to other sources.
async function bundle(entry, format, replacements) {
  const { outputFiles: [output], metafile } = await build({
    absWorkingDir: directory,
    entryPoints: [entry],
    bundle: true,
    format,
    target: 'es2022',
    charset: 'utf8',
    minifyWhitespace: true,
    minifySyntax: true,
    lineLimit: 160,
    write: false,
    metafile: true,
    plugins: [{
      name: 'standalone-sources',
      setup(buildContext) {
        buildContext.onLoad({ filter: /\.js$/ }, ({ path }) => {
          const file = relative(directory, path).split(sep).join('/');
          return replacements[file] === undefined ? undefined : { contents: replacements[file] };
        });
      },
    }],
  });
  return { text: output.text.trimEnd(), inputs: metafile.inputs };
}

// The modules that the page imports, nearest first, so that the browser can fetch them all
// at once instead of finding them one after another. Those of the workers follow: they are
// in the cache by the time the workers ask for them.
async function listModules() {
  const paths = new Set();
  for (const entry of [appEntry, workerEntry]) {
    const { inputs } = await bundle(entry, 'esm', {}), found = new Set([entry]);
    for (const path of found) {
      for (const { path: next, kind } of inputs[path].imports) if (kind === 'import-statement') found.add(next);
    }
    for (const path of found) paths.add(path);
  }
  return [...paths];
}

const modulesStart = '<!-- Modules in the order in which they are needed, written by scripts/build-standalone.mjs. -->\n';
const webStart = '  <!-- For the web only. fractal-explorer.html does without. -->\n';
const webEnd = '  <!-- End of the part for the web. -->\n';

export async function buildPage() {
  const page = read('index.html'), start = page.indexOf(modulesStart), end = page.indexOf(webEnd);
  if (start < 0 || end < start) throw new Error('Could not find the list of modules in index.html');
  const links = (await listModules()).map((path) => `  <link rel="modulepreload" href="./${path}">\n`);
  return page.slice(0, start + modulesStart.length) + links.join('') + page.slice(end);
}

export async function buildStandalone() {
  const worker = await bundle(workerEntry, 'iife', {
    [`${rasterDirectory}/raster-worker-assets.js`]: `export const mandelbrotWasmUrl = ${JSON.stringify(dataUrl('native/mandelbrot.wasm', 'application/wasm'))};`,
  });
  const app = await bundle(appEntry, 'esm', {
    [`${rasterDirectory}/raster-worker-assets.js`]: `export function createRasterWorker() {
      const url = URL.createObjectURL(new Blob([${JSON.stringify(worker.text)}], { type: 'text/javascript' }));
      try {
        return new Worker(url);
      } finally {
        URL.revokeObjectURL(url);
      }
    }`,
    'src/ui/thumbnails.js': swap(read('src/ui/thumbnails.js'), "new URL('../../assets/thumbnails.webp', import.meta.url).href",
      JSON.stringify(dataUrl('assets/thumbnails.webp', 'image/webp'))),
  });
  let page = read('index.html');
  page = page.slice(0, page.indexOf(webStart)) + page.slice(page.indexOf(webEnd) + webEnd.length);
  page = swap(page, 'href="./assets/icon.svg"', `href="${dataUrl('assets/icon.svg', 'image/svg+xml')}"`);
  page = swap(page, '<link rel="stylesheet" href="./src/explorer.css">', `<style>\n${read('src/explorer.css').trimEnd()}\n</style>`);
  page = swap(page, `<script type="module" src="./${appEntry}"></script>`,
    `<script type="module">\n${app.text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}\n</script>`);
  const outside = page.match(/(?:src|href)="\.[^"]*"/);
  if (outside) throw new Error(`The single file still refers to another one: ${outside[0]}`);
  return `${page.trimEnd()}\n`;
}

const entry = process.argv[1];
if (entry && pathToFileURL(resolve(entry)).href === import.meta.url) {
  writeFileSync(new URL('index.html', root), await buildPage());
  writeFileSync(new URL('fractal-explorer.html', root), await buildStandalone());
}
