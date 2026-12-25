// The formulas and dimensions on the labels, against the code that draws the figures and against
// computations of their own.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getExhibitPath } from '../src/diagrams/curves.js';
import { exhibitNotes } from '../src/diagrams/exhibit-notes.js';
import { aizawaDerivative, lorenzDerivative, rosslerDerivative, rungeKuttaStep, thomasDerivative, thomasFrictions } from '../src/diagrams/flows.js';
import { gumowskiMiraParameters, gumowskiMiraStep } from '../src/diagrams/gumowski-mira.js';
import { henonParameters, ikedaParameters, tinkerbellParameters } from '../src/diagrams/planar-maps.js';

const eachNote = (check) => { for (const [name, note] of Object.entries(exhibitNotes)) check(note, name); };

// A formula such as 'x² − y² + 0.9x' as a function of { x, y, … }, through its JavaScript form:
// products get their sign, raised digits become powers, and x′ is spelled x_.
function readFormula(text) {
  const tokens = text.match(/(?:sin|cos) \p{L}|f\(|\d+(?:\.\d+)?|\p{L}′?|\S/gu);
  const spelled = { '−': '-', '²': '**2', '³': '**3' };
  const source = tokens.map((token, index) => {
    const product = index && /[\p{L}\d′²³)]$/u.test(tokens[index - 1]) && /^[\p{L}\d(]/u.test(token);
    // JavaScript refuses −x² without brackets, so a leading minus sign is taken from zero.
    const leading = token === '−' && (!index || /\($/.test(tokens[index - 1]));
    return (product ? '*' : leading ? '0' : '') + (spelled[token] ?? token.replace('′', '_').replace(/^(sin|cos) (.)/u, 'Math.$1($2)'));
  }).join('');
  const names = ['x', 'y', 'z', 'b', 'μ', 'f', 'x_'];
  const evaluate = new Function(...names, `return ${source}`);
  return (values) => evaluate(...names.map((name) => values[name]));
}

// The parts of a formula, split where the page may break its line.
const partsOf = (name) => exhibitNotes[name].formula.split(/, (?![^()]*\))/);
// The equations of a formula by their left sides, x′ for 'x′ = …'.
const equationsOf = (name) => Object.fromEntries(partsOf(name).map((part) => {
  const [left, right] = part.split(' = ');
  return [left.replace('(x)', ''), readFormula(right)];
}));

const samples = [[0.3, -0.7, 0.45], [-1.2, 0.8, 1.6], [2.1, 1.3, -0.4]];
const assertClose = (actual, expected, message) => actual.forEach((value, index) => {
  assert.ok(Math.abs(value - expected[index]) < 1e-12 * (1 + Math.abs(value)), `${message}: ${actual} instead of ${expected}`);
});

// The right sides of a flow as a function of the point.
function flowOf(name) {
  const { 'x′': dx, 'y′': dy, 'z′': dz } = equationsOf(name);
  // The friction of the Thomas attractor is one of its settings.
  const fixed = { b: thomasFrictions[0] };
  return ([x, y, z]) => [dx, dy, dz].map((side) => side({ x, y, z, ...fixed }));
}

test('the formulas of the flows are the equations that the app follows', () => {
  const derivatives = { lorenz: lorenzDerivative, rossler: rosslerDerivative, thomas: thomasDerivative, aizawa: aizawaDerivative };
  for (const [name, derivative] of Object.entries(derivatives)) {
    for (const point of samples) assertClose(flowOf(name)(point), derivative(point), name);
  }
});

// One step of a planar map as its label gives it.
function mapOf(name, constants) {
  const { 'x′': nextX, 'y′': nextY, f } = equationsOf(name);
  const values = { ...constants, f: (x) => f({ ...constants, x }) };
  return ([x, y]) => {
    const x_ = nextX({ ...values, x, y });
    return [x_, nextY({ ...values, x, y, x_ })];
  };
}

const ikedaFormula = /^zₙ₊₁ = 1 \+ ([\d.]+)zₙ exp\(i\(([\d.]+) − (\d+)\/\(1 \+ \|zₙ\|²\)\)\)$/;
const [u, start, pull] = exhibitNotes.ikeda.formula.match(ikedaFormula).slice(1).map(Number);
const ikedaStep = ([x, y]) => {
  const angle = start - pull / (1 + x * x + y * y);
  return [1 + u * (x * Math.cos(angle) - y * Math.sin(angle)), u * (x * Math.sin(angle) + y * Math.cos(angle))];
};

test('the formulas of the planar maps have the parameters of the app', () => {
  const { a, b } = henonParameters, t = tinkerbellParameters;
  for (const [x, y] of samples) {
    assertClose(mapOf('henon')([x, y]), [1 - a * x * x + y, b * x], 'henon');
    assertClose(mapOf('tinkerbell')([x, y]), [x * x - y * y + t.a * x + t.b * y, 2 * x * y + t.c * x + t.d * y], 'tinkerbell');
    for (const μ of gumowskiMiraParameters) {
      assertClose(mapOf('gumowskiMira', { μ })([x, y]), gumowskiMiraStep(x, y, μ), `gumowskiMira ${μ}`);
    }
  }
  assert.equal(u, ikedaParameters.u);
});

// The turns of a path in steps of an angle, 1 for one step to the left.
const turnsOf = (points, angle) => points.slice(2).map(([x, y], index) => {
  const [[px, py], [qx, qy]] = points.slice(index, index + 2);
  const turn = Math.atan2((qx - px) * (y - qy) - (qy - py) * (x - qx), (qx - px) * (x - qx) + (qy - py) * (y - qy));
  return Math.round(turn / angle);
});

// The same turns from the rules in a label: 'A → B−A−B, B → A+B+A（60°）'.
function turnsFromRules(name, start, generation) {
  const { formula } = exhibitNotes[name];
  const rules = Object.fromEntries([...formula.matchAll(/([A-Z]) → ([A-Z+−]+)/g)].map(([, letter, word]) => [letter, word]));
  const degrees = Number(formula.match(/（(\d+)°）/)[1]), draws = formula.includes('F') ? 'F' : 'AB';
  let word = start;
  for (let i = 0; i < generation; i++) word = word.replace(/[A-Z]/g, (letter) => rules[letter] ?? letter);
  const turns = [];
  let turn = 0;
  for (const letter of word) {
    if (letter === '+') turn++;
    else if (letter === '−') turn--;
    else if (draws.includes(letter)) {
      turns.push(turn);
      turn = 0;
    }
  }
  const full = 360 / degrees, wrap = (value) => value - full * Math.round(value / full);
  return { turns: turns.slice(1).map(wrap), angle: degrees * Math.PI / 180 };
}

test('the rewriting rules on the labels draw the curves of the app', () => {
  const starts = {
    gosper: 'A', hilbert: 'A', levy: 'F', kochline: 'F', terdragon: 'F', arrowhead: 'A', minkowski: 'F', kochisland: 'F+F+F+F',
  };
  for (const [name, start] of Object.entries(starts)) {
    const { turns, angle } = turnsFromRules(name, start, 3), full = Math.round(2 * Math.PI / angle);
    const drawn = turnsOf(getExhibitPath(name, 3), angle);
    // Half a turn has no side, and a closed curve may list its first edge once more.
    const side = (turn) => (Math.abs(turn) * 2 === full ? full / 2 : turn + 0);
    assert.deepEqual(drawn.slice(0, turns.length).map(side), turns.map(side), name);
  }
});

test('the corners of the dragon curve turn as its label says', () => {
  const [, left, right] = exhibitNotes.dragon.formula.match(/m ≡ (\d) で左, m ≡ (\d) で右（mod 4）/).map(Number);
  const turns = turnsOf(getExhibitPath('dragon', 8), Math.PI / 2);
  turns.forEach((turn, index) => {
    let m = index + 1;
    while (m % 2 === 0) m /= 2;
    assert.equal(m % 4, turn === 1 ? left : right, `corner ${index + 1}`);
  });
});

test('the peano curve has as many steps as its label says', () => {
  assert.match(exhibitNotes.peano.formula, /9ⁿ − 1 本/);
  assert.equal(getExhibitPath('peano', 2).length - 1, 9 ** 2 - 1);
});

// The root of a function that rises between two numbers.
function solve(f, low, high) {
  for (let i = 0; i < 60; i++) {
    const middle = (low + high) / 2;
    if (f(middle) < 0) low = middle; else high = middle;
  }
  return low;
}

// A number as text agrees with a value if it is the value rounded to its digits.
const assertRounded = (text, value, message) => assert.equal(text, value.toFixed(text.split('.')[1]?.length ?? 0), message);

test('dimensions with logarithms are worked out correctly', () => {
  const read = (text) => (text.startsWith('√') ? Math.sqrt(Number(text.slice(1))) : Number(text));
  eachNote(({ dimension }, name) => {
    if (!dimension?.[0].startsWith('log')) return;
    const [, top, bottom, sign, value] = dimension[0].match(/^log (\S+) \/ log (\S+) (≈|=) ([\d.]+)$/);
    const exact = Math.log(read(top)) / Math.log(read(bottom));
    assertRounded(value, exact, name);
    assert.equal(sign, Math.abs(exact - Number(value)) < 1e-12 ? '=' : '≈', name);
  });
});

test('the pieces and scales on the labels of self-similar figures give their dimensions', () => {
  const raised = (text) => Number(text.replace('ⁿ', ''));
  for (const name of ['koch', 'triangle', 'carpet', 'menger', 'cantor', 'tetra']) {
    const { formula, dimension } = exhibitNotes[name];
    const [, pieces, scale] = formula.match(/(\d+ⁿ) [本個]、(?:辺|長さ) 1\/(\d+ⁿ)$/);
    assert.match(dimension[0], new RegExp(`^log ${raised(pieces)} / log ${raised(scale)} `), name);
  }
});

test('dimensions of boundaries and orbits follow from their equations', () => {
  const golden = (1 + Math.sqrt(5)) / 2;
  const tribonacci = solve((β) => β ** 3 - β ** 2 - β - 1, 1, 2);
  // The polynomial of Duvall and Keesling for the boundary of the Lévy curve.
  const levyRoot = solve((λ) => [1, -3, 3, -3, 2, 4, -8, 8, -16, 8].reduce((sum, factor) => sum * λ + factor), 1.9, 2);
  const boundary = (text) => text.match(/境界は約([\d.]+)）/)[1];
  const values = {
    // The number of edges on the boundary grows with the root of a cubic, in steps of √2.
    dragon: Math.log(solve((λ) => λ ** 3 - λ ** 2 - 2, 1, 2)) / Math.log(Math.SQRT2),
    terdragon: Math.log(4) / Math.log(3),
    gosper: Math.log(3) / Math.log(Math.sqrt(7)),
    levy: Math.log(levyRoot) / Math.log(Math.SQRT2),
    // Ito and Kimura: the root of λ⁴ = 2λ + 1, by steps of √β.
    rauzy: Math.log(solve((λ) => λ ** 4 - 2 * λ - 1, 1, 2)) / Math.log(Math.sqrt(tribonacci)),
  };
  for (const [name, value] of Object.entries(values)) assertRounded(boundary(exhibitNotes[name].dimension[0]), value, name);
  assertRounded(exhibitNotes.rauzy.formula.match(/β ≈ ([\d.]+)/)[1], tribonacci, 'rauzy');
  assertRounded(exhibitNotes.penrose.formula.match(/≈ ([\d.]+)/)[1], golden, 'penrose');
  assertRounded(exhibitNotes.ammannBeenker.formula.match(/≈ ([\d.]+)/)[1], 1 + Math.SQRT2, 'ammannBeenker');
});

// McMullen's algorithm for the points that remain when three equal mirrors, whose centers lie at the
// distance 1 from the middle, reflect each other: the points are sorted by their first mirrors, and at
// the right power the sizes of the parts, each a reflection of larger ones, neither grow nor shrink.
function mirrorDimension(radius, length) {
  const mirrors = [0, 1, 2].map((k) => [Math.cos(2 * Math.PI * k / 3), Math.sin(2 * Math.PI * k / 3)]);
  const shrinking = ([mx, my], [x, y]) => radius ** 2 / ((x - mx) ** 2 + (y - my) ** 2);
  const reflect = (k, [x, y]) => {
    const [mx, my] = mirrors[k], scale = shrinking(mirrors[k], [x, y]);
    return [mx + scale * (x - mx), my + scale * (y - my)];
  };
  let words = [[]];
  for (let i = 0; i < length; i++) words = words.flatMap((word) => [0, 1, 2].filter((k) => k !== word.at(-1)).map((k) => [...word, k]));
  const places = new Map(words.map((word, index) => [word.join(''), index]));
  // A point that remains in each part: the mirrors go on in turn, far enough to forget where it starts.
  const points = words.map((word) => {
    const last = word.at(-1), all = [...word, ...Array.from({ length: 30 }, (_, i) => (last + 1 + i) % 3)];
    return all.reduceRight((point, k) => reflect(k, point), [0, 0]);
  });
  const larger = words.map(([first, ...rest]) => [0, 1, 2].filter((k) => k !== rest.at(-1)).map((k) => {
    const place = places.get([...rest, k].join(''));
    return [place, shrinking(mirrors[first], points[place])];
  }));
  const growth = (power) => {
    let sizes = words.map(() => 1), most = 1;
    for (let i = 0; i < 40; i++) {
      const next = larger.map((parts) => parts.reduce((sum, [place, scale]) => sum + sizes[place] * scale ** power, 0));
      most = Math.max(...next);
      sizes = next.map((size) => size / most);
    }
    return most;
  };
  return solve((power) => 1 - growth(power), 0.1, 1);
}

test('the dimension of the points that three mirrors leave', () => {
  // McMullen's table passes 1/2 at mirrors that cut arcs of about 94 degrees out of their common circle.
  assert.ok(Math.abs(mirrorDimension(Math.sin(47 * Math.PI / 180), 7) - 0.5) < 0.01);
  assertRounded(exhibitNotes.inversion.dimension[0].replace('約', ''), mirrorDimension(0.84, 8), 'inversion');
});

test('numbers in the texts follow from their formulas', () => {
  const numberIn = (text, pattern) => text.match(pattern)[1];
  const { kochisland, logisticBifurcation, henon, apollonian, fern, levy } = exhibitNotes;
  assertRounded(numberIn(kochisland.story, /海岸線は約([\d.]+)倍/), 9 / Math.sqrt(17), 'kochisland');
  assertRounded(numberIn(logisticBifurcation.look, /≈ ([\d.]+)/), 1 + Math.sqrt(8), 'logisticBifurcation');
  assertRounded(numberIn(levy.story, /約([\d.]+)より/), Math.log(4) / Math.log(3), 'levy');
  assertRounded(numberIn(fern.look, /約([\d.]+)倍/), Math.hypot(0.85, 0.04), 'fern');
  // At the fixed point of the Hénon map the bands get closer by the smaller root of s² + 2axs − b.
  const { a, b } = henonParameters, x = (b - 1 + Math.sqrt((1 - b) ** 2 + 4 * a)) / (2 * a);
  assertRounded(numberIn(henon.look, /約([\d.]+)倍/), 1 / (Math.sqrt((a * x) ** 2 + b) - a * x), 'henon');
  const curvatures = numberIn(apollonian.story, /曲率は、.*と数えて (.+?) で/).split('、')
    .map((text) => Number(text.replace('−', '-')));
  const total = curvatures.reduce((sum, value) => sum + value, 0), squares = curvatures.reduce((sum, value) => sum + value ** 2, 0);
  assert.equal(total ** 2, 2 * squares, 'apollonian');
});

test('the dimensions of the automaton follow from the number of its cells', () => {
  const cellsOf = (rule, rows) => {
    let row = new Uint8Array(2 * rows + 1), count = 0;
    row[rows] = 1;
    for (let i = 0; i < rows; i++) {
      for (const cell of row) count += cell;
      row = row.map((cell, x) => (row[x - 1] ?? 0) ^ (row[x + 1] ?? 0) ^ (rule === 150 ? cell : 0));
    }
    return count;
  };
  const [rule90, rule150] = exhibitNotes.automaton.dimension[0].match(/\d\.\d+/g);
  assertRounded(rule90, Math.log2(cellsOf(90, 256) / cellsOf(90, 128)), 'rule 90');
  assertRounded(rule150, Math.log2(cellsOf(150, 256) / cellsOf(150, 128)), 'rule 150');
});

// The dimension after Kaplan and Yorke: how fast two neighboring points part along an orbit,
// against how fast areas or volumes shrink there, both as logarithms per step.
function lyapunovDimension(step, shrinking, start, { steps, directions }) {
  const near = 1e-7;
  let point = start;
  for (let i = 0; i < 2000; i++) point = step(point);
  let other = point.with(0, point[0] + near), parting = 0, shrunk = 0;
  for (let i = 0; i < steps; i++) {
    if (i % 8 === 0) shrunk += 8 * shrinking(point); // enough for the mean
    point = step(point);
    other = step(other);
    const distance = Math.hypot(...point.map((value, index) => other[index] - value));
    parting += Math.log(distance / near);
    other = other.map((value, index) => point[index] + (value - point[index]) * near / distance);
  }
  return directions + parting / (parting - shrunk);
}

// How a function of a point changes along one of its coordinates.
function slope(f, point, k) {
  const h = 1e-5, ahead = f(point.with(k, point[k] + h)), behind = f(point.with(k, point[k] - h));
  return ahead.map((value, index) => (value - behind[index]) / (2 * h));
}

// The runs here are short to stay fast, which costs about 0.01. The orbit of aizawa changes so slowly
// between its regions that its label gives one decimal; 20 to 40 million steps gave 2.285 to 2.289.
test('the Lyapunov dimensions follow from the formulas', () => {
  const check = (name, dimension) => {
    const value = exhibitNotes[name].dimension[0].replace('約', ''), tolerance = value.length > 3 ? 0.02 : 0.05;
    assert.ok(Math.abs(dimension - Number(value)) < tolerance, `${name}: ${dimension} instead of ${value}`);
  };
  const maps = {
    henon: [mapOf('henon'), [0.1, 0.1]], ikeda: [ikedaStep, [0.1, 0.1]], tinkerbell: [mapOf('tinkerbell'), [-0.72, -0.64]],
  };
  for (const [name, [step, start]] of Object.entries(maps)) {
    const shrinking = (point) => {
      const [[a, b], [c, d]] = [slope(step, point, 0), slope(step, point, 1)];
      return Math.log(Math.abs(a * d - b * c));
    };
    check(name, lyapunovDimension(step, shrinking, start, { steps: 20_000, directions: 1 }));
  }
  // Along a flow nothing changes in its own direction, which counts as one more dimension.
  const flows = {
    lorenz: [lorenzDerivative, 0.01], rossler: [rosslerDerivative, 0.04], thomas: [thomasDerivative, 0.1], aizawa: [aizawaDerivative, 0.02],
  };
  for (const [name, [derivative, dt]] of Object.entries(flows)) {
    const step = (point) => rungeKuttaStep(derivative, point, dt);
    const shrinking = (point) => dt * [0, 1, 2].reduce((sum, k) => sum + slope(derivative, point, k)[k], 0);
    check(name, lyapunovDimension(step, shrinking, [0.1, 0, 0], { steps: 30_000, directions: 2 }));
  }
});
