import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveFrame, curveTable, getExhibitPath } from '../src/diagrams/curve-rules.js';
import { grownGenerations, walkCurve } from '../src/diagrams/curve-walk.js';
import { curveStage } from '../src/diagrams/curves.js';
import { diagrams, worldSpan } from '../src/diagrams/diagram-catalog.js';
import { fromViewFixed } from '../src/view/classic-view.js';

const curves = Object.keys(diagrams).filter((name) => diagrams[name].options?.playback);

// Walks a curve in a picture `size` pixels wide and high around (x, y), and records the lines
// as lists of points in exhibit coordinates. `longest` is the longest way the pen goes at once,
// in segments.
function walk(name, generation, { x = 0, y = 0, unit = 100, size = 1000, grown = 0, growth = 0, progress = 1, octave = 2, octaves = 0 } = {}) {
  const table = curveTable(name), { pieces } = curveFrame(name, generation);
  const depth = generation - table.firstGeneration + grown;
  const segment = Math.hypot(pieces[0][2], pieces[0][3]) * unit * table.ratio ** (depth + growth);
  const lines = [], positions = [];
  let line, last, longest = 0;
  const toExhibit = (screenX, screenY) => [(screenX - size / 2) / unit + x, (size / 2 - screenY) / unit + y];
  const tip = walkCurve({
    table, depth, growth, progress, octaves, octave, width: size, height: size, margin: 1.5 * segment,
    roots: pieces.map(([px, py, dx, dy]) => [size / 2 + (px - x) * unit, size / 2 - (py - y) * unit, dx * unit, -dy * unit]),
  }, {
    from(screenX, screenY) { last = toExhibit(screenX, screenY); },
    vertex(screenX, screenY, position) {
      const point = toExhibit(screenX, screenY);
      if (!line) lines.push(line = []);
      line.push(point);
      positions.push(position);
      if (last) longest = Math.max(longest, distance(last, point) * unit / segment);
      last = point;
    },
    skip() {},
    end() { line = last = undefined; },
    lift() { line = last = undefined; },
  });
  return { lines, positions, longest, tip: tip && toExhibit(tip.x, tip.y) };
}

const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);

test('following a curve down its table of smaller copies gives the same line as its rewriting rules', () => {
  assert.equal(curves.length, 11);
  for (const name of curves) {
    const { min } = diagrams[name].options.generation;
    for (const generation of [min, min + 1, min + 2]) {
      const path = getExhibitPath(name, generation), { lines } = walk(name, generation);
      assert.equal(lines.length, 1);
      assert.equal(lines[0].length, path.length, `${name} ${generation}`);
      assert(path.every((point, index) => distance(point, lines[0][index]) < 1e-9), `${name} ${generation}`);
    }
  }
});

test('the drawn share of a curve ends at that share of its segments', () => {
  for (const name of curves) {
    const generation = diagrams[name].options.generation.min + 1;
    const path = getExhibitPath(name, generation);
    for (const progress of [0, 0.125, 0.3, 0.5, 0.77, 0.999]) {
      const { lines: [line], tip } = walk(name, generation, { progress });
      const place = progress * (path.length - 1), index = Math.floor(place + 1e-9), part = place - index;
      const expected = path[index].map((value, axis) => value + (path[index + 1][axis] - value) * part);
      assert(distance(line.at(-1), expected) < 1e-9, `${name} ${progress}`);
      if (tip) assert(distance(tip, expected) < 1e-9, `${name} ${progress}`);
      assert(path.slice(0, index + 1).every((point, vertex) => distance(point, line[vertex]) < 1e-9), `${name} ${progress}`);
    }
  }
});

test('a close view shows every line that passes through it and nothing else', () => {
  for (const name of curves) {
    const { min } = diagrams[name].options.generation;
    const generation = min + 1, grown = Math.round(6 / Math.log2(curveTable(name).count));
    const whole = walk(name, generation, { grown }).lines[0];
    const [x, y] = whole[Math.floor(whole.length * 0.37)];
    const unit = 100, size = 30, half = size / unit / 2;
    const { lines, longest } = walk(name, generation, { grown, x, y, unit, size });
    assert(longest < 1.01, `${name} should not draw across places that are off screen`);
    const inside = ([px, py]) => Math.abs(px - x) < half && Math.abs(py - y) < half;
    const seen = lines.flat().filter(inside), expected = whole.filter(inside);
    assert(expected.length > 2);
    assert.equal(seen.length, expected.length, name);
    assert(expected.every((point, index) => distance(point, seen[index]) < 1e-9), name);
    assert(lines.flat().length < whole.length, `${name} should leave out what is off screen`);
  }
});

test('a smaller generation grows out of the line without a jump', () => {
  for (const name of curves) {
    const generation = diagrams[name].options.generation.min + 1;
    const before = walk(name, generation).lines[0], after = walk(name, generation, { grown: 1 }).lines[0];
    const { count, edges } = curveTable(name);
    const start = walk(name, generation, { growth: 1e-9 }).lines[0], end = walk(name, generation, { growth: 1 - 1e-9 }).lines[0];
    assert.equal(start.length, after.length);
    assert(after.every((point, index) => distance(point, end[index]) < 1e-7), name);
    // At the start all the new vertices lie on the old line.
    for (let index = 0; index < before.length - 1; index++) {
      assert(distance(start[index * count + (edges ? 0 : 1)], before[index]) < 1e-7, name);
    }
  }
});

test('curves keep their exact shape forty levels down', () => {
  for (const name of curves) {
    const generation = diagrams[name].options.generation.min + 1, table = curveTable(name);
    const { grown } = grownGenerations(40, table.ratio, generation, 50);
    const [x, y] = getExhibitPath(name, generation)[0];
    const size = 600, unit = 2 ** 40 * size / 2;
    const { lines } = walk(name, generation, { grown, x, y, unit, size });
    const { pieces } = curveFrame(name, generation);
    const step = Math.hypot(pieces[0][2], pieces[0][3]) * table.ratio ** (generation - table.firstGeneration + grown);
    let steps = 0;
    for (const line of lines) for (let index = 1; index < line.length; index++) {
      assert(Math.abs(distance(line[index - 1], line[index]) / step - 1) < 0.02, name);
      steps++;
    }
    assert(steps > 20 && steps < 20000, `${name}: ${steps}`);
  }
});

// How far the nearest vertex of a curve is from a place, in heights of a view 2^`zoom` times
// closer than one 2 units high.
function gapAt(name, generation, x, y, zoom) {
  const { grown } = grownGenerations(zoom, curveTable(name).ratio, generation, 50), size = 600, unit = 2 ** zoom * size / 2;
  const points = walk(name, generation, { grown, x, y, unit, size }).lines.flat();
  return Math.min(...points.map((point) => distance(point, [x, y]))) * unit / size;
}

test('the target of the endless zoom lies on every curve at any depth', () => {
  for (const name of curves) {
    const [x, y] = diagrams[name].focus.map(fromViewFixed), { generation } = diagrams[name].options;
    for (const zoom of [3, 9, 17, 28, 40]) assert(gapAt(name, generation.initial, x, y, zoom) < 0.1, `${name} ${zoom}`);
  }
});

test('close highlights stay on their curve in every generation', () => {
  for (const name of curves) {
    const { highlights, options: { generation: { min, max } } } = diagrams[name];
    for (const { x, y, zoom, label } of highlights) {
      if (typeof x !== 'function' || zoom < 2.2) continue;
      for (let generation = min; generation <= max; generation++) {
        assert(gapAt(name, generation, x({ generation }), y({ generation }), zoom) < 0.12, `${name} ${generation} ${label}`);
      }
    }
  }
});

test('a view comes to rest on finished generations in a picture of any shape', () => {
  for (const [width, height] of [[910, 870], [1390, 1050], [390, 600], [780, 390], [1920, 1080]]) {
    for (const name of curves) {
      const { startZoom, highlights, maxLevel, options: { generation: { initial } } } = diagrams[name];
      const stageAt = (zoom) => curveStage(name, initial, { width, height, unit: height * 2 ** zoom / worldSpan(name, width / height) });
      const { grown, growth, zoom } = stageAt(startZoom);
      assert(grown === 0 && growth === 0 && zoom < 0.02, `${name} opens too large at ${width}x${height}`);
      for (const { zoom: closer, label } of highlights) assert(stageAt(closer).growth % 1 === 0, `${name} ${width}x${height} ${label}`);
      assert(stageAt(Number(maxLevel)).growth % 1 === 0, `${name} ${width}x${height} at the end of the automatic zoom`);
    }
  }
});

test('colors along a curve change without a jump at any zoom', () => {
  for (const name of curves) {
    const { count } = curveTable(name), { min } = diagrams[name].options.generation;
    const grown = Math.round(13 / Math.log2(count)) - min;
    for (const octaves of [0, 0.5, 1, 1.4]) {
      const { positions } = walk(name, min, { grown, octaves, octave: 1 });
      assert(positions.every((value) => value > -1e-9 && value < 1 + 1e-9));
      // The colors run once through each cell of at most this many generations.
      const largest = 1.01 * count ** Math.ceil(octaves) / count ** (min + grown - 1);
      for (let index = 1; index < positions.length; index++) {
        assert(Math.abs(positions[index] - positions[index - 1]) < largest, `${name} ${octaves} ${index}`);
      }
    }
  }
});

test('everything that a piece is ever replaced by lies in its disc', () => {
  for (const name of curves) {
    const { kinds } = curveTable(name);
    for (const { center, radius, pieces } of kinds) {
      const visit = (current, [x, y], [a, b], depth) => {
        assert(Math.hypot(x - center[0], y - center[1]) <= radius + 1e-9, name);
        if (depth) for (const { kind, start: [c, d], turn: [e, f] } of current) {
          visit(kinds[kind].pieces, [x + c * a - d * b, y + c * b + d * a], [e * a - f * b, e * b + f * a], depth - 1);
        }
      };
      visit(pieces, [0, 0], [1, 0], Math.round(12 / Math.log2(pieces.length)));
    }
  }
});

test('the opening view shows the whole curve in every generation, on screens of any shape', () => {
  for (const name of curves) {
    const { startZoom = 0, centerX = 0n, centerY = 0n, options: { generation: { min, max } } } = diagrams[name];
    const center = [centerX, centerY].map(fromViewFixed);
    for (const aspect of [0.46, 0.75, 1, 1.6, 2.2]) {
      const height = worldSpan(name, aspect) * 2 ** -startZoom, size = [height * aspect, height];
      for (let generation = min; generation <= Math.min(max, min + 8); generation++) {
        const path = getExhibitPath(name, generation);
        for (const axis of [0, 1]) {
          let reach = 0;
          for (const point of path) reach = Math.max(reach, Math.abs(point[axis] - center[axis]));
          assert(reach < 0.485 * size[axis], `${name} ${generation} at ${aspect}: ${(reach / size[axis]).toFixed(3)} of the view`);
        }
      }
    }
  }
});
