import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { compileForCpu } from '../src/rendering/glsl-to-js.js';
import { palettes } from '../src/rendering/palettes.js';
import { patternSource, patternUniforms } from '../src/rendering/patterns/scenes.js';
import { toneTable } from '../src/rendering/patterns/tones.js';

const run = (source, uniforms, ...parameters) => {
  const { set, call, result } = compileForCpu(source, 'paint');
  set(uniforms);
  return call(...parameters) ?? Array.from(result);
};
const near = (actual, expected) => assert(expected.every((value, index) => Math.abs(actual[index] - value) < 1e-12), `${actual} instead of ${expected}`);

test('shaders give the same numbers on the CPU as in GLSL', () => {
  near(run(`
    const float HALF = 0.5; // A comment.
    uniform vec2 uPlaces[3];
    float twice(float x);
    float twice(float x) { return 2.0 * x; }
    vec4 paint(vec2 place) {
      vec2 swapped = place.yx, d = swapped - vec2(1.0);
      d.x += twice(HALF);
      float sum = 0.0;
      for (int k = 0; k < 5; k++) {
        if (k == 1) continue;
        if (k > 3) break;
        sum += float(k);
      }
      /* Swizzles on both sides must not see each other's results. */
      d.xy = d.yx;
      return vec4(d, sum, dot(place, uPlaces[2]) > 0.0 ? mod(-1.0, 4.0) : -1.0);
    }`, { uPlaces: [0, 0, 0, 0, 1, 2] }, 3, 4), [2, 4, 5, 3]);
  near(run(`
    vec3 paint(float x) {
      vec3 v = mix(vec3(0.0), vec3(1.0, 2.0, 4.0), x);
      return max(v, 0.75) * smoothstep(0.0, 2.0, 1.0);
    }`, {}, 0.5), [0.375, 0.5, 1]);
  const picture = { width: 2, height: 1, data: Float32Array.of(0, 1, 2, 3, 4, 5, 6, 7) };
  const source = 'uniform sampler2D uPicture; vec4 paint(vec2 p) { return textureLod(uPicture, p, 0.0); }';
  near(run(source, { uPicture: picture }, 0.5, 0.5), [2, 3, 4, 5]);
});

test('the translator refuses what it does not know', () => {
  assert.throws(() => compileForCpu('float paint(float x) { return y; }', 'paint'), /unknown name y/);
  assert.throws(() => compileForCpu('vec2 paint(vec2 p) { return reflect(p, p); }', 'paint'), /reflect/);
  assert.throws(() => compileForCpu('float other(float x) { return x; }', 'paint'), /no function paint/);
});

test('the shaders use no word that GLSL reserves', () => {
  // The translator does not notice them, a browser refuses the shader.
  const reserved = new Set(`active asm attribute cast centroid class coherent common discard double enum extern external filter
    fixed flat goto half inline input interface invariant layout long namespace noinline noperspective output partition patch
    public readonly resource restrict sample shared short sizeof smooth static subroutine superp switch template this typedef
    union unsigned using varying volatile writeonly`.split(/\s+/));
  for (const { pattern, group } of Object.values(diagrams)) {
    if (group !== 'patterns') continue;
    const words = patternSource(pattern).replace(/\/\/.*/g, '').match(/[a-z]\w*/gi);
    assert.deepEqual(words.filter((word) => reserved.has(word)), []);
  }
});

const root3 = Math.sqrt(3);
const turned = ([x, y], angle) => [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)];
const onHexagons = (points) => points.map(([x, y]) => [x / 7, y / (4 * root3)]);
const spread = (count, from, to) => Array.from({ length: count }, (_, index) => from + (to - from) * (index + 0.5) / count);
const sixTurns = (points) => spread(6, -Math.PI / 6, 11 * Math.PI / 6).flatMap((angle) => points.map((point) => turned(point, angle)));
const arc = (x, y) => spread(60, 0, 2 * Math.PI).map((angle) => [x + 0.5 * Math.cos(angle), y + 0.5 * Math.sin(angle)]);

// Where the lines of the traditional patterns run in a tile. They have been there since the first release.
const lines = {
  // Circles of radius 1/2 on the corners and the middle.
  shippo: [2, [...arc(0, 0), ...arc(0.5, 0.5)]],
  // Fans of radius 1/2 in rows 1/4 apart, each row in front of the one above.
  seigaiha: [1, [[0, 0], [0.5, 0.25]].flatMap(([x, y]) => arc(0, 0)
    .filter((point) => [[-0.5, -0.25], [0.5, -0.25], [0, -0.5]].every((front) => Math.hypot(point[0] - front[0], point[1] - front[1]) > 0.53))
    .map((point) => [point[0] + x, point[1] + y]))],
  // The sides of triangles with unit sides, and lines from their centers to the corners.
  asanoha: [-1, onHexagons(sixTurns([...spread(12, 0.1, 0.9).map((x) => [x, 0]), ...spread(12, 0.1, 0.5).map((x) => [x, x / root3])]))],
  // Hexagons of unit width around the corners of those triangles.
  kikko: [-1, onHexagons(sixTurns(spread(12, -0.26, 0.26).map((y) => [0.5, y])))],
};

test('the lines of the traditional patterns lie where geometry wants them', () => {
  const height = 1080, offsets = Array.from({ length: 11 }, () => ({ x: 0, y: 0 }));
  for (const [name, [octave, points]] of Object.entries(lines)) {
    const { set, call, result } = compileForCpu(`uniform vec2 uResolution;${patternSource(diagrams[name].pattern)}`, 'paint');
    set({ ...patternUniforms(1, 0, offsets), uResolution: [height, height], uTones: toneTable(palettes[5]) });
    const lightAt = (x, y) => (call(x / 2 ** octave, y / 2 ** octave), result[0]);
    const step = 6 / height * 2 ** octave;
    assert(points.length > 30, name);
    for (const [x, y] of points) {
      const around = spread(8, 0, 2 * Math.PI).map((angle) => lightAt(x + step * Math.cos(angle), y + step * Math.sin(angle)));
      const mean = around.reduce((sum, light) => sum + light, 0) / around.length;
      assert(lightAt(x, y) > 1.25 * mean, `${name} has no line at ${x}, ${y}: ${lightAt(x, y)} among ${mean}`);
    }
  }
});

test('exactly one way leads from each place of a labyrinth to each other, and the thread follows it', () => {
  const source = `uniform vec2 uResolution;${patternSource(diagrams.labyrinth.pattern)}`;
  const walls = compileForCpu(source, 'wallsAt'), thread = compileForCpu(source, 'threadAt');
  const count = 640, middle = 0.243; // Cells per side of a well, and a line on the ninth wall. Nothing inside of it counts.
  const placeOf = (index) => (index + 0.5) / count * 2 - 1;
  const [rock, light] = [new Uint8Array(count * count), new Uint8Array(count * count)];
  for (let row = 0; row < count; row++) for (let column = 0; column < count; column++) {
    const x = placeOf(column), y = placeOf(row), index = row * count + column, m = Math.max(Math.abs(x), Math.abs(y));
    if (m < middle) continue;
    walls.call(x, y, 1);
    rock[index] = m > 0.99 || walls.result[0] < 0 ? 1 : 0;
    light[index] = thread.call(x, y, m, 1) < 0.006 ? 1 : 0;
    assert(!light[index] || m > 0.96 || walls.result[1] > 0, `the thread runs into a wall at ${x}, ${y}`);
  }
  // The parts of the area with a value, whose cells touch at the sides or also at the corners.
  const parts = (cells, value, corners) => {
    const seen = new Uint8Array(cells.length);
    let found = 0;
    for (let start = 0; start < cells.length; start++) {
      if (seen[start] || cells[start] !== value) continue;
      found++;
      const open = [start];
      seen[start] = 1;
      while (open.length) {
        const index = open.pop(), column = index % count;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const next = index + dy * count + dx;
          if (!corners && dx && dy || column + dx < 0 || column + dx >= count || cells[next] !== value || seen[next]) continue;
          seen[next] = 1;
          open.push(next);
        }
      }
    }
    return found;
  };
  assert.equal(parts(rock, 0, false), 1, 'places that cannot be reached');
  assert.equal(parts(rock, 1, true), 1, 'walls that one can walk around');
  assert.equal(parts(light, 1, true), 1, 'pieces of thread');
});

test('narrow pictures show the same places, with the motif as large as their width allows', () => {
  const offsets = Array.from({ length: 11 }, (_, index) => ({ x: 0.3 * 2 ** (index - 5) % 1, y: 0.7 * 2 ** (index - 5) % 1 }));
  for (const aspect of [0.35, 0.65, 0.9]) for (const phase of [0, 0.4, 0.95]) {
    const { uPhase, uOffsets } = patternUniforms(aspect, phase, offsets);
    assert(uPhase >= 0 && uPhase < 1);
    const whole = Math.round(phase - Math.log2(aspect) - uPhase);
    for (let index = 0; index < 11; index++) {
      const octave = index - 5 + whole, expected = 0.3 * 2 ** octave + 0.2 * 2 ** (octave - phase); // 0.2 heights to the right.
      const actual = uOffsets[2 * index] + 0.2 / aspect * 2 ** (index - 5 - uPhase);
      const change = expected - actual;
      assert(Math.abs(change - Math.round(change)) < 1e-9, `aspect ${aspect}, phase ${phase}, octave ${octave}: ${change}`);
    }
  }
});

test('all palettes give the patterns the same lightness', () => {
  const lightnessOf = (r, g, b) => 0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    + 0.7936177850 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    - 0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  for (const palette of palettes) {
    const { width, height, data } = toneTable(palette);
    for (let index = 0; index < width * height; index++) {
      const color = data.subarray(4 * index, 4 * index + 3), column = index % width;
      assert(color.every((channel) => channel >= 0 && channel <= 1));
      const error = Math.abs(lightnessOf(...color) - column / (width - 1));
      assert(column < 25 || column > 230 || error < 0.035, `${palette.name ?? palettes.indexOf(palette)} column ${column}: ${error}`);
    }
  }
});
