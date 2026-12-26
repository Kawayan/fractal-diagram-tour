import { fastLog, fastPower } from '../../diagrams/fast-math.js';
import { margin, smoothCells } from './density-cells.js';
import { hueCount, toneCount, toneTable } from './tone-table.js';

// Turns the sums of points of light into colors. All functions that take a while call
// pause() between rows and return nothing once it tells that the picture is not wanted any more.

// Blurs a picture with `channels` values per cell over 2 * radius + 1 cells in both directions.
export function boxBlur(picture, columns, rows, radius, channels = 1) {
  const share = 1 / (2 * radius + 1);
  const pass = (from, to, lines, length, lineStep, step) => {
    for (let line = 0; line < lines; line++) {
      for (let start = line * lineStep, end = start + channels; start < end; start++) {
        let sum = 0;
        for (let index = -radius; index < length; index++) {
          if (index + radius < length) sum += from[start + (index + radius) * step];
          if (index - radius - 1 >= 0) sum -= from[start + (index - radius - 1) * step];
          if (index >= 0) to[start + index * step] = sum * share;
        }
      }
    }
  };
  const between = new Float32Array(picture.length);
  pass(picture, between, rows, columns, channels * columns, channels);
  pass(between, picture, columns, rows, channels, channels * columns);
}

// The light of a tone, from the ink (0) to the lightest color (1). Tones are even steps of
// the lightness in OKLab, the cube root of the light, and start at the lightness of the ink.
const inkLightness = 0.13, inkLight = inkLightness ** 3, lightRange = 1 - inkLight, toneRange = 1 - inkLightness;
function lightOf(tone) {
  const lightness = inkLightness + toneRange * tone;
  return (lightness * lightness * lightness - inkLight) / lightRange;
}
const cubeRoot = fastPower(1 / 3);
const toneOfLight = (light) => (cubeRoot(light * lightRange + inkLight) - inkLightness) / toneRange;

// Glow is worked out in blocks of this many pixels, enough for something so soft.
const glowUnit = 4;

// Turns the sums of `points` points into RGBA pixels. The exposure gives the density, in
// shares of all points per unit of area, that is just visible (`floor`) and that is drawn
// almost in the lightest tone (`white`). Figures that concentrate on strands get denser the
// finer the cells are, by the power `growth` of the resolution; the exposure is meant for
// cells of the size `cell`. `glow` is the light that spreads around bright parts, and
// `clumping` the number of points that tend to fall together. Behind the points there may be a
// dim surface, `behind`, from lightBehind().
async function develop(cells, points, exposure, { width, height, viewHeight, step, palette, behind }, finest, pause) {
  const { floor, white, growth = 0, cell, glow = 0.3, clumping = 1 } = exposure;
  const estimate = await smoothCells(cells, clumping, finest, pause);
  if (!estimate) return;
  const columns = cells.columns >> finest, border = margin >> finest;
  const gain = (step / cell) ** growth / (points * step * step * floor), range = 1 / Math.log(1 + white / floor);
  // Brightness from 0 to 1 in even steps to the eye, and the hue, for every pixel.
  const tones = new Float32Array(width * height), hues = new Float32Array(width * height);
  const glowColumns = Math.ceil(width / glowUnit), glowRows = Math.ceil(height / glowUnit);
  const shine = new Float32Array(2 * glowColumns * glowRows), blockShare = 1 / (glowUnit * glowUnit);
  function expose(row) {
    let to = row * width, at = 2 * ((row + border) * columns + border);
    const block = 2 * (row / glowUnit | 0) * glowColumns;
    for (let column = 0; column < width; column++, at += 2, to++) {
      const count = estimate[at];
      if (!(count > 0)) continue;
      let tone = fastLog(1 + count * gain) * range;
      if (tone > 0.75) tone = 1 - 0.25 * Math.exp((0.75 - tone) / 0.25);
      const hue = Math.min(1, estimate[at + 1] / count);
      tones[to] = tone;
      hues[to] = hue;
      // Bright parts spread more of their light.
      const own = lightOf(tone), light = own * own * blockShare, into = block + 2 * (column / glowUnit | 0);
      shine[into] += light;
      shine[into + 1] += light * hue;
    }
  }
  for (let row = 0; row < height; row++) {
    expose(row);
    if (!(await pause())) return;
  }
  const reach = Math.max(1, Math.round(viewHeight / 110 / glowUnit));
  for (let pass = 0; pass < 3; pass++) boxBlur(shine, glowColumns, glowRows, reach, 2);

  const table = toneTable(palette);
  const pixels = new Uint8Array(4 * width * height);
  let upper = new Float32Array(2 * width), lower = new Float32Array(2 * width);
  function widen(row, target) {
    const start = 2 * Math.max(0, Math.min(glowRows - 1, row)) * glowColumns;
    for (let column = 0; column < width; column++) {
      const x = Math.max(0, (column + 0.5) / glowUnit - 0.5), left = Math.min(glowColumns - 1, x | 0), part = x - left;
      const a = start + 2 * left, b = start + 2 * Math.min(glowColumns - 1, left + 1);
      target[2 * column] = shine[a] + part * (shine[b] - shine[a]);
      target[2 * column + 1] = shine[a + 1] + part * (shine[b + 1] - shine[a + 1]);
    }
  }
  function paint(row, below) {
    let from = row * width, to = 4 * from;
    for (let column = 0; column < width; column++, from++, to += 4) {
      let tone = tones[from], hue = hues[from];
      const extra = glow * (upper[2 * column] + below * (lower[2 * column] - upper[2 * column]));
      const more = behind ? behind.lights[from] : 0;
      if (extra + more > 1e-7) {
        // Each light only adds to what the ones before it leave dark.
        const extraHue = glow * (upper[2 * column + 1] + below * (lower[2 * column + 1] - upper[2 * column + 1]));
        const own = lightOf(tone), second = more * (1 - own), third = 1 - own - second;
        hue = (own * hue + (more ? second * behind.hues[from] : 0) + third * extraHue) / (own + second + third * extra);
        tone = toneOfLight(own + second + third * extra);
      }
      // Scattering by up to one step hides the steps between dark levels and between hues.
      let grain = 0.06711056 * column + 0.00583715 * row;
      grain = 52.9829189 * (grain - Math.floor(grain));
      grain -= Math.floor(grain);
      const index = 3 * ((hue * (hueCount - 1) + grain | 0) * toneCount + (tone * (toneCount - 1) | 0));
      pixels[to] = table[index] + grain;
      pixels[to + 1] = table[index + 1] + grain;
      pixels[to + 2] = table[index + 2] + grain;
      pixels[to + 3] = 255;
    }
  }
  widen(0, lower);
  for (let row = 0, block = -2; row < height; row++) {
    const y = (row + 0.5) / glowUnit - 0.5, top = Math.floor(y);
    if (top !== block) {
      block = top;
      [upper, lower] = [lower, upper];
      widen(top + 1, lower);
    }
    paint(row, y - top);
    if (!(await pause())) return;
  }
  return pixels;
}

// Neighboring tones behind the points that differ by more than this get more samples.
const edge = 0.012, edgeSamples = 9;

// The light and hue behind the points at every pixel, from backdrop(x, y, to), which writes the
// tone and the hue at a place of the world. A coarse one has the same light for 2 by 2 pixels;
// in a fine one the edges are smooth.
export async function lightBehind(backdrop, { left, top, step }, width, height, coarse, pause) {
  const tones = new Float32Array(width * height), hues = new Float32Array(width * height), to = new Float64Array(2), unit = coarse ? 2 : 1;
  for (let row = 0; row < height; row += unit) {
    for (let column = 0; column < width; column += unit) {
      backdrop(left + (column + (unit - 1) / 2) * step, top - (row + (unit - 1) / 2) * step, to);
      for (let y = row; y < Math.min(height, row + unit); y++) {
        for (let x = column; x < Math.min(width, column + unit); x++) {
          tones[y * width + x] = to[0];
          hues[y * width + x] = to[1];
        }
      }
    }
    if (!(await pause())) return;
  }
  const lights = tones.map(lightOf);
  if (coarse) return { lights, hues };
  for (let row = 0; row < height; row++) {
    for (let column = 0, at = row * width; column < width; column++, at++) {
      const differs = (other) => Math.abs(tones[at] - tones[other]) > edge;
      const beside = (column && differs(at - 1)) || (column < width - 1 && differs(at + 1));
      if (!beside && !(row && differs(at - width)) && !(row < height - 1 && differs(at + width))) continue;
      let light = lights[at], hue = light * hues[at];
      for (let k = 1; k < edgeSamples; k++) {
        backdrop(left + (column + (k * 0.7548776662466927 + 0.5) % 1 - 0.5) * step, top - (row + (k * 0.5698402909980532 + 0.5) % 1 - 0.5) * step, to);
        const own = lightOf(to[0]);
        light += own;
        hue += own * to[1];
      }
      lights[at] = light / edgeSamples;
      if (light) hues[at] = hue / light;
    }
    if (!(await pause())) return;
  }
  return { lights, hues };
}

// Doubles the size of a picture. The four nearest pixels share in every new one.
function enlarge(small, smallWidth, smallHeight, width, height) {
  const pixels = new Uint8Array(4 * width * height);
  for (let row = 0, to = 0; row < height; row++) {
    const near = row >> 1, far = Math.max(0, Math.min(smallHeight - 1, near + (row & 1 ? 1 : -1)));
    for (let column = 0; column < width; column++, to += 4) {
      const inner = column >> 1, outer = Math.max(0, Math.min(smallWidth - 1, inner + (column & 1 ? 1 : -1)));
      const a = 4 * (near * smallWidth + inner), b = 4 * (near * smallWidth + outer);
      const c = 4 * (far * smallWidth + inner), d = 4 * (far * smallWidth + outer);
      for (let channel = 0; channel < 4; channel++) {
        pixels[to + channel] = (9 * small[a + channel] + 3 * (small[b + channel] + small[c + channel]) + small[d + channel] + 8) >> 4;
      }
    }
  }
  return pixels;
}

// The picture of the sums as RGBA pixels. The frame has its size, the height of the view and
// the step per pixel, the palette, and optionally behind(), which gives the light behind the
// points at full or half the resolution. A quick picture is worked out at half the size.
export async function developCells(cells, points, exposure, { width, height, viewHeight = height, step, palette, behind }, pause, quick = false) {
  const lights = await behind?.(quick);
  if (behind && !lights) return;
  if (!quick) return (await develop(cells, points, exposure, { width, height, viewHeight, step, palette, behind: lights }, 0, pause))?.buffer;
  const half = { width: Math.ceil(width / 2), height: Math.ceil(height / 2), viewHeight: viewHeight / 2, step, palette, behind: lights };
  const small = await develop(cells, points, exposure, half, 1, pause);
  return small && enlarge(small, half.width, half.height, width, height).buffer;
}
