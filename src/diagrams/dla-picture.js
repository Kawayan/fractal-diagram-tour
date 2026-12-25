import { cycleRamp, decodeTable, encodeLevels, encodeSize, linearCycleRamp, rampSize } from '../rendering/color-ramp.js';
import { dlaComparing, dlaPanels } from '../view/dla-layout.js';
import { boxBlur } from '../rendering/raster/density-picture.js';
import { shallowViewport } from '../rendering/raster/viewport.js';
import { ccaBox } from './cca.js';
import { dlaModels } from './diagram-catalog.js';
import { ccaState, growDla, grownParticles } from './dla.js';
import { aggregateRods, clusterRods, curveOf, piece, pieceOf, piecesFor, thinnest } from './dla-rods.js';
import { smooth } from './smooth.js';

// World units per lattice site. The box of the cluster aggregation keeps the size it had
// with 3,000 particles in a box of 216 sites.
const siteSize = 1 / 74, ccaSiteSize = 216 / 74 / ccaBox;

// Particles that have just arrived are thicker.
const arrival = 1.6;
// Light from the upper left, the same for the grains and for the whole crystal.
const light = [-0.5, 0.6, 0.62];
// Cells of the coarse picture that the glow and the broad relief come from, along the shorter
// side of the view, so that the glow is as wide in a picture of any size.
const cellsAcross = 130;

// Noise below one level, which hides the steps of the faint glow.
const noiseSide = 64;
const noise = Float32Array.from({ length: noiseSide ** 2 }, (_, at) => {
  const pattern = 0.06711056 * (at % noiseSide) + 0.00583715 * Math.floor(at / noiseSide);
  const spread = 52.9829189 * (pattern - Math.floor(pattern));
  return spread - Math.floor(spread);
});

// For every pixel of a panel the highest rod and its height there, both in pixels. Heights
// below zero are distances from the edge of a rod. They stay in memory, so that a growing
// cluster only adds new rods and those that became thicker.
const layers = [];

function layerFor(index, key, area, count) {
  const old = layers[index];
  if (key && old?.key === key && old.count <= count) return old;
  const { nearest, height } = old?.nearest.length === area ? old : { nearest: new Int32Array(area), height: new Float32Array(area) };
  nearest.fill(-1);
  height.fill(-1);
  layers[index] = { nearest, height, key, count: 0, radii: undefined };
  return layers[index];
}

const thinnestPixels = 0.62; // the radius of the thinnest rods seen from far away

// At a lower resolution these are too wide for their place in the view. What share of them is
// there, so that they give as much light as in a picture with a pixel for every dot. `radius`
// is the true one, in pixels.
const shareOfRod = (radius, dot) => Math.max(radius, thinnestPixels * Math.min(1, dot)) / Math.max(radius, thinnestPixels);

// A rod is swept by a ball whose radius changes by `slope`. The highest ball over a point
// lies at (x·d + radius·slope)·alongScale along the rod; it leans towards the thick end.
const alongScale = (dx, dy, slope) => 1 / Math.max(1e-9, dx * dx + dy * dy - slope * slope);

function placeRods(layer, rods, { width, height: panelHeight, viewport: { left, top, step } }, size) {
  const { nearest, height, radii } = layer, unit = size / step, pieces = piecesFor(rods, unit);
  for (let index = 0; index < rods.count * pieces; index++) {
    const rod = pieces === 1 ? index : Math.floor(index / pieces);
    if (radii && rod < layer.count && radii[rod] === rods.r0[rod] && radii[rods.parent[rod]] === rods.r1[rod]) continue;
    pieceOf(rods, index, pieces);
    const ax = (piece[0] * size - left) / step, ay = (top - piece[1] * size) / step;
    const dx = (piece[4] - piece[0]) * unit, dy = (piece[1] - piece[5]) * unit;
    const radius = Math.max(thinnestPixels, piece[2] * unit), slope = Math.max(thinnestPixels, piece[6] * unit) - radius;
    const margin = Math.max(radius, radius + slope) + 1, scale = alongScale(dx, dy, slope), shift = radius * slope;
    const firstColumn = Math.max(0, Math.ceil(ax + Math.min(0, dx) - margin));
    const lastColumn = Math.min(width - 1, Math.floor(ax + Math.max(0, dx) + margin));
    const lastRow = Math.min(panelHeight - 1, Math.floor(ay + Math.max(0, dy) + margin));
    for (let row = Math.max(0, Math.ceil(ay + Math.min(0, dy) - margin)); row <= lastRow; row++) {
      const y = row - ay;
      for (let column = firstColumn, at = row * width + column; column <= lastColumn; column++, at++) {
        const x = column - ax, along = Math.max(0, Math.min(1, (x * dx + y * dy + shift) * scale));
        const offX = x - along * dx, offY = y - along * dy, square = offX * offX + offY * offY, reach = radius + along * slope;
        const inside = reach * reach - square, value = inside > 0 ? Math.sqrt(inside) : reach - Math.sqrt(square);
        if (value > height[at]) {
          height[at] = value;
          nearest[at] = index;
        }
      }
    }
  }
  layer.count = rods.count;
  layer.radii = rods.r0;
}

// Averages the four channels several times over, which comes close to a Gaussian.
function blur(values, columns, rows, radius, rounds) {
  if (radius) for (let round = 0; round < rounds; round++) boxBlur(values, columns, rows, radius, 4);
}

// The coarse picture: how much of each cell the rods cover, and their light, weighted
// towards the newest particles. One more cell on each side takes in the edges.
function coarsePicture({ nearest, height: heights }, rods, { width, height }, cellSize, ramp, pieces, unit, dot) {
  const columns = Math.ceil(width / cellSize) + 2, rows = Math.ceil(height / cellSize) + 2;
  const glow = new Float32Array(4 * columns * rows), share = 1 / cellSize ** 2;
  for (let row = 0; row < height; row++) {
    const cells = (Math.floor(row / cellSize) + 1) * columns + 1;
    for (let column = 0, at = row * width; column < width; column++, at++) {
      if (nearest[at] < 0) continue;
      const rod = pieces === 1 ? nearest[at] : Math.floor(nearest[at] / pieces);
      const covered = share * shareOfRod(rods.r0[rod] * unit, dot) * Math.max(0, Math.min(1, heights[at] + 0.5));
      const cell = 4 * (cells + (column / cellSize | 0)), entry = 3 * (rods.tone[rod] * rampSize | 0);
      const age = rod / rods.count, strength = covered * (rods.box ? 0.4 : 0.25 + 0.75 * age * age + 2.5 * rods.fresh[rod]);
      glow[cell] += covered;
      glow[cell + 1] += strength * ramp[entry];
      glow[cell + 2] += strength * ramp[entry + 1];
      glow[cell + 3] += strength * ramp[entry + 2];
    }
  }
  return { columns, rows, glow };
}

// Side by side, the glow of a cluster ends softly before the next panel instead of at a line.
function fadeGlow(glow, columns, rows, { seams }, reach) {
  const nearSeam = (before, cell, count, after) => smooth(Math.min(before ? cell - 1 : reach, after ? count - 2 - cell : reach) / reach);
  for (let row = 0, at = 0; row < rows; row++) {
    const down = nearSeam(seams.top, row, rows, seams.bottom);
    for (let column = 0; column < columns; column++, at += 4) {
      const share = down * nearSeam(seams.left, column, columns, seams.right);
      for (let channel = 1; channel < 4; channel++) glow[at + channel] *= share;
    }
  }
}

const levelOf = (value) => encodeLevels[Math.min(encodeSize, value * encodeSize) | 0];

// Shades the rods of a panel, with a glow around them, into the pixels of the picture.
function shadePanel(pixels, stride, panel, layer, rods, size, { palette, dot = 1, height: whole, viewHeight = whole }) {
  const { width, height } = panel, { nearest, height: heights } = layer;
  const { left, top, step } = panel.viewport, unit = size / step;
  const ramp = linearCycleRamp(palette), ink = 3 * rampSize, white = 3 * Math.floor(palette.peak * rampSize);
  // The shorter side of the view, or of its panel.
  const side = Math.min(width, height) * viewHeight / whole, cellSize = Math.max(1, Math.round(side / cellsAcross));
  const pieces = piecesFor(rods, unit), { columns, rows, glow } = coarsePicture(layer, rods, panel, cellSize, ramp, pieces, unit, dot);
  blur(glow, columns, rows, Math.round(3 * dot / cellSize), 2);
  const wide = glow.slice(), inkWord = cycleRamp(palette)[rampSize];
  blur(wide, columns, rows, Math.max(1, Math.round(side / 34 / cellSize)), 3);
  if (panel.seams) {
    fadeGlow(glow, columns, rows, panel, Math.max(2, side / 9 / cellSize));
    fadeGlow(wide, columns, rows, panel, Math.max(2, side / 9 / cellSize));
  }
  // The glow in the levels of the screen, which are smooth enough to interpolate, and the
  // density of the branches behind it.
  const soft = new Float32Array(4 * columns * rows), glowing = new Uint8Array(columns * rows);
  for (let cell = 0; cell < columns * rows; cell++) {
    const at = 4 * cell;
    glowing[cell] = Number(wide[at] > 1e-5);
    for (let channel = 0; channel < 3; channel++) {
      soft[at + channel] = levelOf(ramp[ink + channel] + 0.3 * glow[at + channel + 1] + 0.62 * wide[at + channel + 1]);
    }
    soft[at + 3] = wide[at];
  }

  const line = new Float32Array(4 * columns);
  for (let row = 0; row < height; row++) {
    const down = (row + 0.5) / cellSize + 0.5, cellRow = Math.min(rows - 2, down | 0), v = down - cellRow, base = cellRow * columns;
    const noiseRow = row % noiseSide * noiseSide, target = (panel.y + row) * stride + panel.x;
    for (let i = 0, above = 4 * base, below = above + 4 * columns; i < 4 * columns; i++) {
      line[i] = soft[above + i] + v * (soft[below + i] - soft[above + i]);
    }
    // The values of the cells lie in their middles, half a cell from their edges.
    for (let cell = 0, middle = -cellSize / 2; middle < width; cell++, middle += cellSize) {
      const first = target + Math.max(0, Math.ceil(middle)), last = target + Math.min(width, Math.ceil(middle + cellSize)), above = base + cell;
      if (!(glowing[above] | glowing[above + 1] | glowing[above + columns] | glowing[above + columns + 1])) {
        pixels.fill(inkWord, first, last);
        continue;
      }
      const from = 4 * cell, u = (first - target - middle + 0.5) / cellSize;
      const redStep = (line[from + 4] - line[from]) / cellSize, greenStep = (line[from + 5] - line[from + 1]) / cellSize;
      const blueStep = (line[from + 6] - line[from + 2]) / cellSize;
      let red = line[from] + u * cellSize * redStep, green = line[from + 1] + u * cellSize * greenStep;
      let blue = line[from + 2] + u * cellSize * blueStep;
      for (let at = first; at < last; at++, red += redStep, green += greenStep, blue += blueStep) {
        const grit = noise[noiseRow + (at - target) % noiseSide];
        pixels[at] = 0xff000000 | (blue + grit) << 16 | (green + grit) << 8 | red + grit;
      }
    }
    for (let column = 0, at = row * width; column < width; column++, at++) {
      if (nearest[at] >= 0) {
        const rod = pieces === 1 ? nearest[at] : Math.floor(nearest[at] / pieces);
        const fresh = rods.fresh[rod];
        const covered = shareOfRod(rods.r0[rod] * unit, dot) * Math.min(1, heights[at] + 0.5 + fresh * (arrival - 1) * Math.max(1, unit * thinnest));
        if (covered > 0) {
          const cell = (column + 0.5) / cellSize + 0.5 | 0, above = base + cell, word = pixels[target + column];
          const grit = noise[noiseRow + column % noiseSide];
          pieceOf(rods, nearest[at], pieces);
          const dx = (piece[4] - piece[0]) * unit, dy = (piece[1] - piece[5]) * unit;
          const x = column - (piece[0] * size - left) / step, y = row - (top - piece[1] * size) / step;
          const start = Math.max(thinnestPixels, piece[2] * unit), end = Math.max(thinnestPixels, piece[6] * unit);
          const along = Math.max(0, Math.min(1, (x * dx + y * dy + start * (end - start)) * alongScale(dx, dy, end - start)));
          const reach = start + along * (end - start), nx = (x - along * dx) / reach, ny = (along * dy - y) / reach;
          const far = Math.min(1, nx * nx + ny * ny), nz = Math.sqrt(1 - far);
          const facing = Math.max(0, nx * light[0] + ny * light[1] + nz * light[2]);
          // The crystal as a whole is brighter towards the light and darker where it is dense.
          const density = glow[4 * above];
          const slope = (glow[4 * (above + columns)] - density) * light[1] - (glow[4 * above + 4] - density) * light[0];
          const broad = Math.max(0.6, Math.min(1.4, 1 + 1.6 * slope)) * (1 - 0.35 * line[4 * cell + 3]);
          const grain = smooth((reach - 0.7) / 1.8);
          const bright = broad * (0.84 + grain * (0.18 + 1.02 * facing - 0.84));
          let gloss = facing * facing;
          gloss *= gloss;
          gloss *= gloss * gloss;
          const shine = grain * 0.3 * gloss + 0.6 * fresh;
          const entry = 3 * ((piece[3] + along * (piece[7] - piece[3])) * rampSize | 0);
          const behind = 1 - covered;
          const red = levelOf(behind * decodeTable[word & 255] + covered * (bright * ramp[entry] + shine * ramp[white]));
          const green = levelOf(behind * decodeTable[word >> 8 & 255] + covered * (bright * ramp[entry + 1] + shine * ramp[white + 1]));
          const blue = levelOf(behind * decodeTable[word >> 16 & 255] + covered * (bright * ramp[entry + 2] + shine * ramp[white + 2]));
          pixels[target + column] = 0xff000000 | (blue + grit) << 16 | (green + grit) << 8 | red + grit;
        }
      }
    }
  }
}

// Growing a large cluster takes seconds, so its stages are shown on the way.
const stageTime = 250;

export async function renderDla(job, viewport, isCurrent, emit) {
  const { options, view, scale, width, height, palette, pass } = job;
  const comparing = dlaComparing(options) && Math.max(width, height) >= 3, cca = options.model === dlaModels.cca;
  const columns = options.columns ?? width >= height;
  const panels = comparing ? dlaPanels(width, height, columns) : [{ shape: options.shape, x: 0, y: 0, width, height }];
  for (const panel of panels) {
    const panelScale = comparing ? scale * panel.height / Math.min(panel.width, panel.height) : scale;
    panel.seams = comparing && { left: panel.shape > 0 && columns, right: panel.shape < 2 && columns,
      top: panel.shape > 0 && !columns, bottom: panel.shape < 2 && !columns };
    panel.viewport = shallowViewport(view, panelScale, panel.width, panel.height);
  }
  const size = cca ? ccaSiteSize : siteSize;

  async function draw(particles) {
    const pixels = new Uint32Array(width * height), current = { ...options, particles };
    for (const [index, panel] of panels.entries()) {
      const { left, top, step } = panel.viewport;
      let rods, key;
      if (cca) {
        const state = await ccaState(current, isCurrent);
        if (!state) return;
        rods = aggregateRods(state, current, palette);
      } else {
        const points = await growDla(current, isCurrent, panel.shape);
        if (!points) return;
        const cluster = [options.seed, options.stick, options.model, options.eta, panel.shape].join();
        rods = clusterRods(curveOf(index, cluster, points), points.length, current, palette);
        key = [cluster, panel.width, panel.height, left, top, step].join();
      }
      const layer = layerFor(index, key, panel.width * panel.height, rods.count);
      placeRods(layer, rods, panel, size);
      shadePanel(pixels, width, panel, layer, rods, size, job);
    }
    return isCurrent() ? pixels.buffer : undefined;
  }

  if (!cca && options.highlightFrom === undefined) {
    let grown = Math.min(...panels.map(({ shape }) => grownParticles(options, shape)));
    let stage = Math.max(256, Math.floor(grown / 8)), shown = performance.now();
    while (grown + stage < options.particles) {
      grown += stage;
      const start = performance.now();
      for (const { shape } of panels) if (!await growDla({ ...options, particles: grown }, isCurrent, shape)) return;
      const now = performance.now();
      if (now - start < stageTime / 3) stage *= 2;
      if (now - shown < stageTime) continue;
      const picture = await draw(grown);
      if (!picture) return;
      emit(picture);
      shown = performance.now();
    }
  }
  return draw(options.particles);
}
