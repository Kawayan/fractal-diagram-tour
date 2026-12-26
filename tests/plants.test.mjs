import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { plants } from '../src/diagrams/plant-shapes.js';
import { toViewFixed } from '../src/view/classic-view.js';

const degree = Math.PI / 180;
const systems = [
  { rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' }, angle: 25 },
  { rules: { X: 'F[+X]F[-X]+X', F: 'FF' }, angle: 17 },
  { rules: { X: 'F[-X]F[+FX]+X', F: 'F+F-' }, angle: 29 },
];

// Replaces the letters as often as asked and walks along the result like a turtle. Returns the
// ends of all lines, and the place and direction of every X that is left.
function walkSystem({ rules, angle }, generation) {
  const stack = [], points = [[0, 0]], buds = [];
  let x = 0, y = 0, direction = 90;
  const walk = (letter, remaining) => {
    if (remaining && rules[letter]) for (const next of rules[letter]) walk(next, remaining - 1);
    else if (letter === '+') direction += angle;
    else if (letter === '-') direction -= angle;
    else if (letter === '[') stack.push([x, y, direction]);
    else if (letter === ']') [x, y, direction] = stack.pop();
    else if (letter === 'X') buds.push([x, y, direction]);
    else if (letter === 'F') {
      x += Math.cos(direction * degree);
      y += Math.sin(direction * degree);
      points.push([x, y]);
    }
  };
  walk('X', generation);
  return { points, buds };
}

// The shoots that grow from another one, in the order of the table.
const grownFrom = (plant, { x, y, length, heading }) => plant.shoots.map(([[along, left], turn]) => ({
  x: x + length * (along * Math.cos(heading * degree) - left * Math.sin(heading * degree)),
  y: y + length * (along * Math.sin(heading * degree) + left * Math.cos(heading * degree)),
  length: length * plant.ratio, heading: heading + turn * plant.step,
}));

test('the shoots of every plant sit where its L-system has them', () => {
  plants.forEach((plant, preset) => {
    // Links from earlier versions rely on this: five generations fit the square around the origin.
    const { points, buds } = walkSystem(systems[preset], 5);
    const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
    const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const scale = 2 / Math.max(right - left, top - bottom);
    let shoots = [plant];
    for (let generation = 0; generation < 5; generation++) shoots = shoots.flatMap((shoot) => grownFrom(plant, shoot));
    assert.equal(shoots.length, buds.length);
    shoots.forEach(({ x, y, heading }, index) => {
      const [budX, budY, direction] = buds[index];
      assert(Math.hypot(x - (budX - (left + right) / 2) * scale, y - (budY - (bottom + top) / 2) * scale) < 1e-12, `${preset}: ${index}`);
      // Each further generation turns the stems of the seaweed by half an angle, since its lines
      // bend: F becomes F+F-. The next stem would be one generation behind its bud.
      const bent = preset === 2 ? -systems[2].angle / 2 : 0;
      assert(Math.abs(heading - direction - bent) < 1e-9, `${preset}: ${heading} instead of ${direction + bent}`);
    });
  });
});

test('there are shoots around the target of the endless zoom at any depth', () => {
  const { highlights, focus } = diagrams.plant, deepest = highlights.at(-1);
  plants.forEach((plant, preset) => {
    const x = deepest.x({ preset }), y = deepest.y({ preset });
    assert.deepEqual(focus({ preset }), [toViewFixed(x), toViewFixed(y)]);
    // No tip is farther from the foot of its shoot than this many lengths of its first stem.
    const reach = Math.max(...plant.shoots.map(([place]) => Math.hypot(...place))) / (1 - plant.ratio);
    let around = [plant];
    for (let generation = 0; generation < 42; generation++) {
      around = around.flatMap((shoot) => grownFrom(plant, shoot)).filter((shoot) => Math.hypot(shoot.x - x, shoot.y - y) < reach * shoot.length);
      assert(around.length && around.length < 60, `${preset}: ${around.length} shoots of generation ${generation}`);
    }
  });
});
