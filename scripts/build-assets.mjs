// Draws the pictures in assets/ with the code of the page, in Chrome:
//
//   node scripts/build-assets.mjs [thumbnails] [icons] [card] [--chrome <path>] [--software-gl]
//
//   thumbnails  the opening view of every exhibit, for the catalogue
//   icons       the icons for home screens
//   card        the picture that goes with a link to the page
//
// Run it again after the look of an exhibit, the order of the catalog or a palette changed.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { openChrome } from './lib/chrome.mjs';
import { root, startServer } from './lib/server.mjs';

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: { chrome: { type: 'string' }, 'software-gl': { type: 'boolean' }, out: { type: 'string', default: join(root, 'assets') }, pages: { type: 'string', default: '4' } },
});
const wanted = new Set(positionals.length ? positionals : ['thumbnails', 'icons', 'card']);
const plate = { width: 336, height: 252 };

const save = async (name, dataUrl) => {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
  await writeFile(join(options.out, name), bytes);
  console.log(`${name}: ${Math.round(bytes.length / 1024)} KB`);
};

// Runs in the page: draws the opening views of some exhibits, each as a data URL.
async function drawPlates(names, { width, height }) {
  const [{ drawStill }, { diagrams, initialClassicView, initialExhibitOptions }] = await Promise.all([
    './src/rendering/still.js', './src/diagrams/diagram-catalog.js'].map((path) => import(new URL(path, location))));
  const plates = [];
  for (const name of names) {
    const { palette = 6 } = diagrams[name];
    // Drawn at twice the size, so that fine lines end up smooth.
    const still = await drawStill(name, initialClassicView(name), palette, initialExhibitOptions(name), { width: 2 * width, height: 2 * height });
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { alpha: false });
    context.imageSmoothingQuality = 'high';
    context.drawImage(still, 0, 0, width, height);
    plates.push([name, canvas.toDataURL('image/png')]);
  }
  return plates;
}

// Runs in the page: puts the plates together, row by row.
async function assemble(plates, { width, height }, columns) {
  const canvas = Object.assign(document.createElement('canvas'), { width: columns * width, height: Math.ceil(plates.length / columns) * height });
  const context = canvas.getContext('2d', { alpha: false });
  for (const [index, source] of plates.entries()) {
    const image = new Image();
    image.src = source;
    await image.decode();
    context.drawImage(image, index % columns * width, Math.floor(index / columns) * height);
  }
  return canvas.toDataURL('image/webp', 0.8);
}

// Runs in the page: the crest on the color of the wall.
function drawIcon(size, share) {
  const [ring, star] = document.querySelector('#crest').children;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const context = canvas.getContext('2d', { alpha: false });
  const { wall, accent } = { wall: '#161c3f', accent: '#6fb0ff' };
  context.fillStyle = wall;
  context.fillRect(0, 0, size, size);
  const scale = size * share / 64;
  context.setTransform(scale, 0, 0, scale, size * (1 - share) / 2, size * (1 - share) / 2);
  context.fillStyle = context.strokeStyle = accent;
  context.lineWidth = Number(ring.getAttribute('stroke-width'));
  context.beginPath();
  context.arc(32, 32, Number(ring.getAttribute('r')), 0, 2 * Math.PI);
  context.stroke();
  context.fill(new Path2D(star.getAttribute('d')), 'evenodd');
  return canvas.toDataURL('image/png');
}

// Runs in the page: a view of the Mandelbrot set with the name of the page beside it.
async function drawCard() {
  const [{ drawStill }, { palettes }, { themeOf }, { diagrams }, { sightTarget }, { cameraOf, splitLevel, viewOfPoint }] = await Promise.all([
    './src/rendering/still.js', './src/rendering/palettes.js', './src/ui/theme.js', './src/diagrams/diagram-catalog.js',
    './src/view/sights.js', './src/view/camera.js'].map((path) => import(new URL(path, location))));
  const [width, height, side] = [1200, 630, 380];
  const theme = themeOf(palettes[6]);
  const camera = cameraOf('mandelbrot', (width - side) / height);
  const { zoom, ...point } = sightTarget(diagrams.mandelbrot.highlights[0], {}, camera);
  const [level, phase] = splitLevel(zoom);
  const view = viewOfPoint(point, camera, { level: BigInt(level), phase });
  const still = await drawStill('mandelbrot', view, 6, {}, { width: width - side, height, ratio: 2 });
  const canvas = Object.assign(document.createElement('canvas'), { width: 2 * width, height: 2 * height });
  const context = canvas.getContext('2d', { alpha: false });
  context.scale(2, 2);
  context.fillStyle = theme.wall;
  context.fillRect(0, 0, width, height);
  context.drawImage(still, side, 0, width - side, height);
  const { fontFamily } = getComputedStyle(document.querySelector('.title h2'));
  context.fillStyle = theme.text;
  context.font = `600 52px ${fontFamily}`;
  for (const [index, line] of ['フラクタル', '探索室'].entries()) context.fillText(line, 48, 296 + 70 * index);
  const mark = new Path2D(document.querySelector('#crest path').getAttribute('d'));
  context.translate(44, 96);
  context.scale(1.75, 1.75);
  context.fillStyle = context.strokeStyle = theme.accent;
  context.lineWidth = 3;
  context.fill(mark, 'evenodd');
  context.beginPath();
  context.arc(32, 32, 29.2, 0, 2 * Math.PI);
  context.stroke();
  const small = Object.assign(document.createElement('canvas'), { width, height });
  const out = small.getContext('2d', { alpha: false });
  out.imageSmoothingQuality = 'high';
  out.drawImage(canvas, 0, 0, width, height);
  return small.toDataURL('image/png');
}

const server = await startServer();
await mkdir(options.out, { recursive: true });
const open = async () => {
  const page = await openChrome({ executable: options.chrome, softwareGl: options['software-gl'] });
  await page.setForm('desktop', { reducedMotion: true });
  await page.open(server.url);
  await page.waitFor(() => document.querySelector('#stage')?.dataset.state === 'settled');
  return page;
};

try {
  const page = await open();
  if (wanted.has('thumbnails')) {
    const { thumbnailColumns } = await import('../src/ui/thumbnails.js');
    const names = Object.keys(diagrams), queue = [...names], done = new Map();
    const work = async (page) => {
      while (queue.length) for (const [name, plate_] of await page.evaluate(drawPlates, [queue.shift()], plate)) done.set(name, plate_);
    };
    const others = await Promise.all(Array.from({ length: Number(options.pages) - 1 }, open));
    await Promise.all([page, ...others].map(work));
    await Promise.all(others.map((other) => other.close()));
    await save('thumbnails.webp', await page.evaluate(assemble, names.map((name) => done.get(name)), plate, thumbnailColumns));
  }
  if (wanted.has('icons')) {
    // Systems cut the icon for "maskable" to their own shape, so its picture is smaller.
    for (const [name, size, share] of [['icon-180.png', 180, 0.82], ['icon-192.png', 192, 0.86], ['icon-512.png', 512, 0.86], ['icon-maskable.png', 512, 0.66]]) {
      await save(name, await page.evaluate(drawIcon, size, share));
    }
  }
  if (wanted.has('card')) await save('card.png', await page.evaluate(drawCard));
  if (page.problems.length) console.warn(page.problems.join('\n'));
  await page.close();
} finally {
  server.close();
}
