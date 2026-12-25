import { gumowskiMiraForms, gumowskiMiraInverse, gumowskiMiraOrbits } from './gumowski-mira.js';
import { createOrbits, henonParameters, ikedaParameters } from './planar-maps.js';
import { createAtlas, pointsPerBatch, renderPullBack } from './pull-back.js';

// The tone and hue of up to three lights together. Tones are steps of the lightness, the cube
// root of the light.
function mixLights(to, toneA, hueA, toneB, hueB, toneC = 0, hueC = 0) {
  const a = toneA * toneA * toneA, b = toneB * toneB * toneB, c = toneC * toneC * toneC, light = a + b + c;
  to[0] = Math.cbrt(light);
  to[1] = light > 0 ? (a * hueA + b * hueB + c * hueC) / light : hueA;
}

const points = 2e6;

async function ikeda() {
  const { u } = ikedaParameters, areaLog = -2 * Math.log(u);
  return {
    detail: 1.2, growth: 0.29, folds: 1,
    atlas: await createAtlas({ left: -1.6, bottom: -3, cell: 4.4 / 480, columns: 480, rows: 500 },
      points, createOrbits('ikeda', pointsPerBatch, 3), { floor: 0.15, white: 2.5 }, { floor: 0.03, white: 0.8, radius: 24 }),
    inverse(x, y, to) {
      const across = (x - 1) / u, up = y / u, near = 1 / (1 + across * across + up * up);
      // Exact functions: errors of a fast approximation would show at deep zoom levels.
      const angle = 0.4 - 6 * near, cos = Math.cos(angle), sin = Math.sin(angle), turn = 12 * near * near;
      const oldX = across * cos + up * sin, oldY = up * cos - across * sin;
      to[0] = oldX;
      to[1] = oldY;
      to[2] = (cos + oldY * turn * across) / u;
      to[3] = (sin + oldY * turn * up) / u;
      to[4] = -(sin + oldX * turn * across) / u;
      to[5] = (cos - oldX * turn * up) / u;
      to[6] = areaLog;
    },
    shade: ({ strands, haze, origin }, to) => mixLights(to, 1.45 * strands ** 1.6, 0.05 + origin / 1.2, 0.45 * haze ** 1.9, 0.05),
  };
}

// The orbits of the Hénon map that do not come to the attractor grow beyond all bounds.
const farAway = 1e3, mostSteps = 24;

async function henon() {
  const { a, b } = henonParameters, areaLog = -Math.log(b), silk = new Float64Array(2);
  // A dim cloth behind the attractor. Its folds, inside the region from which every orbit
  // comes to the attractor, show where the point will be after four and five steps. Outside
  // it is lighter the later an orbit goes away, up to a rim of light.
  function lightSilk(startX, startY) {
    let x = startX, y = startY, steps = 0, fourth = 0, fifth = 0;
    for (; steps < mostSteps && Math.abs(x) < farAway; steps++) {
      const next = 1 - a * x * x + y;
      y = b * x;
      x = next;
      if (steps === 3) fourth = x;
      else if (steps === 4) fifth = x;
    }
    if (steps < mostSteps) {
      const time = steps + 1 - Math.log2(Math.log(Math.abs(x)) / Math.log(farAway));
      silk[0] = 0.75 - 0.75 * Math.exp(-((time / 7) ** 2));
      silk[1] = 0.9;
    } else {
      silk[0] = Math.max(0, 0.575 + 0.327 * fifth);
      silk[1] = 0.3 + 0.23 * fourth;
    }
  }
  return {
    // Between the 0.74 of the whole attractor and the 0.65 around its fixed point, so that the
    // strands there do not get darker in deep views.
    detail: 0.6, growth: 0.67, folds: 0.6,
    atlas: await createAtlas({ left: -1.5, bottom: -0.5, cell: 3 / 900, columns: 900, rows: 300 },
      points, createOrbits('henon', pointsPerBatch, 3), { floor: 0.8, white: 60 }, { floor: 0.3, white: 14, radius: 10 }),
    inverse(x, y, to) {
      const oldX = y / b;
      to[0] = oldX;
      to[1] = x - 1 + a * oldX * oldX;
      to[2] = 0;
      to[3] = 1 / b;
      to[4] = 1;
      to[5] = 2 * a * oldX / b;
      to[6] = areaLog;
    },
    shade({ x, y, step, strands, haze, origin }, to) {
      lightSilk(x, y);
      // The cloth has no finer folds to show in enlarged views, so it steps back there.
      mixLights(to, 1.6 * strands ** 1.4, 0.5 + origin / 2.4, 0.6 * haze ** 1.5, 0.1, 0.17 * Math.min(1, (step / 2e-3) ** 0.12) * silk[0], silk[1]);
    },
  };
}

async function gumowskiMira({ mu }) {
  const { middle, size, scale, place } = gumowskiMiraForms.find((form) => form.mu === mu);
  const [width, height] = size, cells = 640, cell = 1.25 * Math.max(width, height) / cells;
  // Densities in shares of the orbit per area of the figure, which covers half of its frame.
  const area = width * height / 2;
  return {
    detail: 0.8, growth: 0.15, folds: 0.5, scale, middle, place,
    atlas: await createAtlas({ left: middle[0] - cells / 2 * cell, bottom: middle[1] - cells / 2 * cell, cell, columns: cells, rows: cells },
      2 * points, gumowskiMiraOrbits(mu, pointsPerBatch, 17), { floor: 0.15 / area, white: 5 / area }, { floor: 0.05 / area, white: 2 / area, radius: 15 }),
    inverse: gumowskiMiraInverse(mu),
    shade: ({ strands, haze, origin }, to) => mixLights(to, 1.75 * strands ** 2, 0.5 + 3 * origin / width, 0.4 * haze ** 1.5, 0.1),
  };
}

export const invertibleMaps = { ikeda, henon, gumowskiMira };

// The latest maps with their tables. A table is finished even if the picture that asked for it
// is no longer wanted, because the next one needs it as well.
const prepared = new Map(), mostPrepared = 4;
function prepare({ name, options }) {
  const key = `${name}:${options?.mu}`;
  if (!prepared.has(key)) {
    if (prepared.size >= mostPrepared) prepared.delete(prepared.keys().next().value);
    prepared.set(key, invertibleMaps[name](options));
  }
  return prepared.get(key);
}

export async function renderInvertibleMap(job, { left, top, step }, isCurrent) {
  const map = await prepare(job);
  if (!isCurrent()) return;
  const { scale = 1, middle = [0, 0], place = [0, 0] } = map;
  const viewport = { left: (left - place[0]) / scale + middle[0], top: (top - place[1]) / scale + middle[1], step: step / scale };
  return renderPullBack(job, viewport, isCurrent, map);
}
