import { sampleTuring, turingTile } from '../diagrams/turing.js';
import { palettes, patternHighlight } from './palettes.js';

const tileSamples = 256;
const octaveCount = 11;

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

const mix = (a, b, t) => a + (b - a) * t;

// Shippō tsunagi: circles of radius 1/2 on a square lattice and on its center points.
// Neighbors on the diagonal overlap in lens-shaped petals.
function shippo(u, v) {
  const lattice = Math.min(Math.hypot(u, v), Math.hypot(1 - u, v), Math.hypot(u, 1 - v));
  const centered = Math.min(Math.hypot(0.5 - u, 0.5 - v), Math.hypot(0.5 - u, 0.5 + v), Math.hypot(0.5 + u, 0.5 - v));
  const outline = Math.exp(-70 * Math.min(Math.abs(lattice - 0.5), Math.abs(centered - 0.5)));
  const lens = (1 - smoothstep(0.47, 0.5, lattice)) * (1 - smoothstep(0.47, 0.5, centered));
  const petal = lens * Math.min(1, 40 * (0.5 - lattice) * (0.5 - centered));
  const middle = Math.min(Math.hypot(u, v), Math.hypot(0.5 - u, 0.5 - v));
  const core = Math.exp(-300 * middle * middle);
  const ring = Math.exp(-60 * Math.abs(middle - 0.17));
  return [0.78 * outline + 0.5 * petal + 0.32 * core + 0.12 * ring, mix(smoothstep(0.05, 0.45, middle), 0.95, lens)];
}

// Seigaiha: rows of concentric fans, each row half a fan to the side of the last and drawn
// in front of the row above. The fans face up, so this tile is not mirrored vertically.
function seigaiha(x, y) {
  const radius = 0.5, row = 0.25;
  for (let line = Math.ceil((y - radius) / row); line <= Math.floor(y / row); line++) {
    const shift = Math.abs(line % 2) * 0.5;
    const centerX = Math.round(x - shift) + shift;
    const reach = Math.hypot(x - centerX, y - line * row);
    if (reach >= radius) continue;
    const band = 4 * reach / radius;
    const arc = Math.exp(-12 * Math.abs(band - Math.round(band)));
    const edge = Math.exp(-60 * (radius - reach));
    return [0.62 * arc + 0.3 * edge + 0.2 * (1 - reach / radius), 0.25 * Math.abs(line % 2) + 0.6 * reach / radius];
  }
  return [0, 0];
}

// Asanoha and kikkō are drawn on a triangular lattice with unit spacing. Seven columns and
// four rows of its 1 × √3 cells fill a tile, with the rows stretched by 1% to close it. The
// mirror lines of the lattice fall on the tile edges, so a quarter tile mirrors seamlessly.
const root3 = Math.sqrt(3);
const hexPoint = (u, v) => [7 * u, 4 * root3 * v];

// The offset from the nearest lattice point: a vertex of asanoha, a hexagon center of kikkō.
function latticeOffset(x, y) {
  const row = Math.floor(y / (root3 / 2));
  let best = [Infinity, Infinity];
  for (const j of [row, row + 1]) {
    const centerX = Math.round(x - j / 2) + j / 2;
    const offset = [x - centerX, y - j * root3 / 2];
    if (Math.hypot(...offset) < Math.hypot(...best)) best = offset;
  }
  return best;
}

// One family of asanoha lines: the horizontal grid lines and the vertical spokes from each
// vertex to the centers of the triangles above and below it.
function asanohaLines(x, y) {
  const rowHeight = root3 / 2;
  const grid = Math.abs(y - rowHeight * Math.round(y / rowHeight));
  const column = Math.round(2 * x);
  const across = Math.abs(x - column / 2);
  const along = y - Math.abs(column % 2) * rowHeight;
  const fromVertex = Math.abs(along - root3 * Math.round(along / root3));
  return Math.min(grid, Math.hypot(across, Math.max(0, fromVertex - 1 / root3)));
}

// Asanoha: each triangle of the grid is split by lines from its center to its corners,
// and the six kites around each vertex form a hemp leaf.
export function asanoha(u, v) {
  let [x, y] = hexPoint(u, v);
  let lines = Infinity;
  for (let turn = 0; turn < 3; turn++) {
    lines = Math.min(lines, asanohaLines(x, y));
    [x, y] = [-0.5 * x - 0.5 * root3 * y, 0.5 * root3 * x - 0.5 * y];
  }
  const [offsetX, offsetY] = latticeOffset(...hexPoint(u, v));
  const reach = Math.hypot(offsetX, offsetY) * root3;
  const leaf = 0.5 + 0.5 * Math.cos(6 * Math.atan2(offsetY, offsetX));
  const core = Math.exp(-40 * reach * reach);
  return [0.8 * Math.exp(-22 * lines) + 0.12 * leaf * (1 - reach) + 0.3 * core, 0.7 * reach + 0.2 * leaf];
}

// Kikkō: hexagons around the lattice points, each outlined twice like a tortoise shell.
export function kikko(u, v) {
  const [x, y] = latticeOffset(...hexPoint(u, v));
  const reach = Math.max(Math.abs(x), Math.abs(0.5 * x + 0.5 * root3 * y), Math.abs(0.5 * x - 0.5 * root3 * y));
  const outer = Math.exp(-28 * (0.5 - reach));
  const inner = Math.exp(-40 * Math.abs(reach - 0.4));
  const shell = 0.18 * (1 - smoothstep(0.1, 0.38, reach));
  const core = Math.exp(-300 * reach * reach);
  return [0.75 * outer + 0.62 * inner + shell + 0.3 * core, mix(smoothstep(0, 0.38, reach), 0.95, smoothstep(0.38, 0.42, reach))];
}

// Keep the tile formulas in sync with the shader in pattern-webgl-renderer.js. A motif gets a point of
// the quarter tile [0, 1/2]², mirrored into a whole tile, unless it is marked full; then it
// gets a point of the whole tile [0, 1)².
const motifs = [
  (u, v) => {
    const sum = u + v;
    const difference = Math.abs(u - v);
    const petal = Math.abs(sum - 0.36) + 0.65 * difference;
    const petalLight = Math.exp(-25 * Math.abs(petal - 0.138));
    const ring = Math.exp(-38 * Math.abs(Math.sqrt(u * u + v * v) - 0.285));
    const veins = 0.5 + 0.5 * Math.cos(30 * (sum - 0.5 * difference));
    return [0.66 * petalLight + 0.23 * ring + 0.11 * veins, smoothstep(0.31, 0.78, sum)];
  },
  (u, v) => {
    const radius = Math.hypot(u, v);
    const angle = Math.atan2(v, Math.max(u, 0.00001));
    const star = 0.235 + 0.105 * Math.cos(8 * angle);
    const petals = Math.exp(-37 * Math.abs(radius - star));
    const rim = Math.exp(-54 * Math.abs(radius - 0.39));
    const core = Math.exp(-180 * radius * radius);
    return [0.68 * petals + 0.22 * rim + 0.38 * core, smoothstep(0.07, 0.45, radius)];
  },
  (u, v) => {
    const square = Math.max(u, v);
    const inner = Math.min(u, v);
    const corridors = Math.exp(-60 * Math.min(Math.abs(square - 0.16), Math.abs(square - 0.36)));
    const diagonal = Math.exp(-48 * Math.abs(u - v)) * smoothstep(0.16, 0.41, square);
    const cross = Math.exp(-52 * inner) * (1 - smoothstep(0.14, 0.31, square));
    return [0.72 * corridors + 0.39 * diagonal + 0.34 * cross, smoothstep(0.03, 0.49, square)];
  },
  (u, v) => {
    const radius = Math.hypot(u, v);
    const other = Math.hypot(0.5 - u, 0.5 - v);
    const wave = 0.5 + 0.25 * (Math.cos(32 * radius) + Math.cos(32 * other));
    const interference = 0.5 + 0.5 * Math.cos(20 * (radius - other));
    return [0.10 + 0.80 * wave * wave, interference];
  },
  shippo,
  { motif: seigaiha, full: true },
  asanoha,
  kikko,
  { motif: (u, v) => sampleTuring(turingTile(0), u, v) },
  { motif: (u, v) => sampleTuring(turingTile(1), u, v) },
];

function sampleMotif(entry) {
  const { motif, full = false } = typeof entry === 'function' ? { motif: entry } : entry;
  // A whole tile needs twice the samples for the same detail as a mirrored quarter.
  const size = full ? 2 * tileSamples : tileSamples;
  const light = new Float32Array(size ** 2);
  const color = new Float32Array(light.length);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = full ? x / size : x / (2 * (size - 1));
      const v = full ? y / size : y / (2 * (size - 1));
      const [intensity, hue] = motif(u, v);
      const index = y * size + x;
      light[index] = intensity ** 1.35;
      color[index] = hue;
    }
  }
  return { light, color, size, full };
}

function sampleAxis(samples, offset, frequency, inverted, { size, full }) {
  for (let pixel = 0; pixel < samples.length; pixel++) {
    const screen = (pixel + 0.5) / samples.length - 0.5;
    const point = offset + (inverted ? -screen : screen) * frequency;
    samples[pixel] = full
      ? Math.min(size - 1, Math.floor((point - Math.floor(point)) * size))
      : Math.round(Math.abs(point - Math.round(point)) * 2 * (size - 1));
  }
}

export function createCanvasRenderer(canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  const sampled = new Map();
  let image;
  let layers;
  let vignette;

  return {
    resize(width, height) {
      const ratio = Math.min(1, Math.sqrt(72000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      image = context.createImageData(canvas.width, canvas.height);
      layers = Array.from({ length: octaveCount }, () => ({
        columns: new Uint16Array(image.width),
        rows: new Uint16Array(image.height),
        weight: 0,
      }));
      vignette = new Float32Array(image.width * image.height);
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const radius = Math.hypot((x + 0.5) / image.width - 0.5, (y + 0.5) / image.height - 0.5);
          vignette[y * image.width + x] = 1.02 - 0.32 * smoothstep(0.16, 0.70, radius);
        }
      }
    },
    draw(aspect, phase, offsets, palette, pattern = 0) {
      if (!sampled.has(pattern)) sampled.set(pattern, sampleMotif(motifs[pattern]));
      const motif = sampled.get(pattern);
      let total = 0;
      const active = [];
      for (let index = 0; index < layers.length; index++) {
        const octave = index - 5;
        const weight = 1 - smoothstep(0, 4, Math.abs(octave - phase));
        if (weight === 0) continue;
        const layer = layers[index];
        const frequency = 2 ** (octave - phase);
        layer.weight = weight;
        sampleAxis(layer.columns, offsets[index].x, frequency * aspect, false, motif);
        sampleAxis(layer.rows, offsets[index].y, frequency, true, motif);
        total += weight;
        active.push(layer);
      }

      const { pattern: [dark, a, b, c], highlight = patternHighlight } = palettes[palette];
      let pixel = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++, pixel++) {
          let light = 0;
          let color = 0;
          for (const layer of active) {
            const tile = layer.rows[y] * motif.size + layer.columns[x];
            light += motif.light[tile] * layer.weight;
            color += motif.color[tile] * layer.weight;
          }
          light /= total;
          const hue = 0.5 + 0.5 * Math.sin(20 * color / total + 8 * light);
          const mid = smoothstep(0.12, 0.55, hue);
          const bright = smoothstep(0.53, 0.9, hue);
          const shade = smoothstep(0.04, 0.69, 1.45 * light + 0.05);
          const glow = 0.55 * smoothstep(0.22, 0.53, light);
          for (let channel = 0; channel < 3; channel++) {
            const base = mix(mix(a[channel], b[channel], mid), c[channel], bright);
            image.data[pixel * 4 + channel] = mix(mix(dark[channel], base, shade), highlight[channel], glow) * vignette[pixel] * 255;
          }
          image.data[pixel * 4 + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
    },
  };
}
