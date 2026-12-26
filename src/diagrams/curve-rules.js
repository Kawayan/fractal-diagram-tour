// The curves made of one line, from rewriting rules, and the same rules as tables of smaller
// copies, so that a curve can be followed down to any depth where it is on screen.

const hilbertRules = { A: '+BF-AFA-FB+', B: '-AF+BFB+FA-' };
const curveRules = {
  dragon: { start: 'A', angle: Math.PI / 2, rules: { A: 'A+B', B: 'A-B' }, draw: 'AB' },
  gosper: { start: 'A', angle: Math.PI / 3, rules: { A: 'A-B--B+A++AA+B-', B: '+A-BB--B-A++A+B' }, draw: 'AB' },
  hilbert: { start: 'A', angle: Math.PI / 2, rules: hilbertRules, draw: 'F' },
  moore: { start: 'AFA+F+AFA', angle: Math.PI / 2, rules: { A: '-BF+AFA+FB-', B: '+AF-BFB-FA+' }, draw: 'F', offset: 1, closed: true },
  peano: { start: 'A', angle: Math.PI / 2, rules: { A: 'AFBFA+F+BFAFB-F-AFBFA', B: 'BFAFB-F-AFBFA+F+BFAFB' }, draw: 'F' },
  levy: { start: 'F', angle: Math.PI / 4, rules: { F: '+F--F+' }, draw: 'F' },
  kochline: { start: 'F', angle: Math.PI / 3, rules: { F: 'F+F--F+F' }, draw: 'F' },
  terdragon: { start: 'F', angle: 2 * Math.PI / 3, rules: { F: 'F+F-F' }, draw: 'F' },
  arrowhead: { start: 'A', angle: Math.PI / 3, rules: { A: 'B-A-B', B: 'A+B+A' }, draw: 'AB' },
  minkowski: { start: 'F', angle: Math.PI / 2, rules: { F: 'F+F-F-FF+F+F-F' }, draw: 'F' },
  kochisland: { start: 'F+F+F+F', angle: Math.PI / 2, rules: { F: 'F-F+F+FFF-F-F+F' }, draw: 'F', closed: true },
};

// The vertices of one generation. Its bounding box is centered on the origin and its longer
// side is 2, which is what the coordinates of a view of the curve refer to.
export function getExhibitPath(name, generation) {
  const { start, angle, rules, draw, offset = 0, closed } = curveRules[name];
  const points = [[0, 0]];
  let x = 0;
  let y = 0;
  let heading = 0;
  const trace = (letter, depth) => {
    if (letter === '+') heading++;
    else if (letter === '-') heading--;
    else if (depth && rules[letter]) {
      for (const next of rules[letter]) trace(next, depth - 1);
    } else if (draw.includes(letter)) {
      x += Math.cos(heading * angle);
      y += Math.sin(heading * angle);
      points.push([x, y]);
    }
  };
  for (const letter of start) trace(letter, generation - offset);
  // A closed line through cells comes back to its start one step after the last letter.
  if (closed && Math.hypot(x, y) > 0.5) points.push(points[0]);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const [px, py] of points) {
    left = Math.min(left, px);
    right = Math.max(right, px);
    bottom = Math.min(bottom, py);
    top = Math.max(top, py);
  }
  const centerX = (left + right) / 2;
  const centerY = (bottom + top) / 2;
  const span = Math.max(right - left, top - bottom);
  return points.map(([px, py]) => [2 * (px - centerX) / span, 2 * (py - centerY) / span]);
}

const multiply = ([a, b], [c, d]) => [a * c - b * d, a * d + b * c];
const divide = ([a, b], [c, d]) => {
  const square = c * c + d * d;
  return [(a * c + b * d) / square, (b * c - a * d) / square];
};

// Where a turtle meets the letters of a word when each of them is one step long: the letters
// that draw take the step, the others mark the places between the steps.
function walkWord(word, { angle, draw, rules }) {
  const places = [];
  let x = 0, y = 0, heading = 0;
  for (const letter of word) {
    if (letter === '+') heading++;
    else if (letter === '-') heading--;
    else {
      const direction = [Math.cos(heading * angle), Math.sin(heading * angle)];
      if (rules[letter]) places.push({ letter, at: [x, y], direction });
      if (draw.includes(letter)) {
        x += direction[0];
        y += direction[1];
      }
    }
  }
  return { places, end: [x, y] };
}

// Rules of two kinds. Where the letters with a rule draw, every edge of a curve is replaced by
// smaller edges between the same ends: a piece is { start, turn } relative to its parent edge
// from 0 to 1. Otherwise every cell of a grid is divided into smaller cells, and the line runs
// through their centers: a piece is { start, turn } relative to the center and the side of
// its parent cell.
function piecesOf(word, curve, edges) {
  const { places, end } = walkWord(word, curve);
  if (edges) {
    return places.map(({ letter, at, direction }) => ({ letter, start: divide(at, end), turn: divide(direction, end) }));
  }
  const xs = places.map(({ at }) => at[0]), ys = places.map(({ at }) => at[1]);
  const left = Math.min(...xs), bottom = Math.min(...ys), side = Math.max(...xs) - left + 1;
  return places.map(({ letter, at, direction }) => ({
    letter,
    start: [(at[0] - left + 0.5) / side - 0.5, (at[1] - bottom + 0.5) / side - 0.5],
    turn: [direction[0] / side, direction[1] / side],
  }));
}

// A disc around each kind of piece that holds everything it is ever replaced by. The center
// comes from the vertices of a few generations. The radius follows from the discs of the
// smaller pieces: first those of one generation, which leaves it too large, and from that
// the ones a few generations down, where the excess hardly counts.
function findDiscs(kinds) {
  // Calls `visit` for everything that replaces a piece after some generations.
  const eachPiece = (kind, generations, visit, origin = [0, 0], turn = [1, 0]) => {
    if (!generations) return visit(kind, origin, turn);
    for (const piece of kind.pieces) {
      const [x, y] = multiply(piece.start, turn);
      eachPiece(kinds[piece.kind], generations - 1, visit, [origin[0] + x, origin[1] + y], multiply(piece.turn, turn));
    }
  };
  const few = Math.ceil(8 / Math.log2(kinds[0].pieces.length));
  for (const kind of kinds) {
    let left = 0, right = 1, bottom = 0, top = 0;
    eachPiece(kind, few, (_, [x, y]) => {
      left = Math.min(left, x);
      right = Math.max(right, x);
      bottom = Math.min(bottom, y);
      top = Math.max(top, y);
    });
    kind.center = [(left + right) / 2, (bottom + top) / 2];
    kind.radius = 0;
  }
  const radiusFrom = (kind, generations) => {
    let radius = 0;
    eachPiece(kind, generations, (piece, [x, y], turn) => {
      const [a, b] = multiply(piece.center, turn);
      radius = Math.max(radius, Math.hypot(x + a - kind.center[0], y + b - kind.center[1]) + Math.hypot(...turn) * piece.radius);
    });
    return radius;
  };
  for (let round = 0; round < 80; round++) {
    for (const kind of kinds) kind.radius = radiusFrom(kind, 1);
  }
  const radii = kinds.map((kind) => radiusFrom(kind, few));
  kinds.forEach((kind, index) => { kind.radius = radii[index]; });
}

const tables = new Map();

// The curve as tables:
//   edges      whether a piece is an edge of the curve, or else a cell it passes through
//   count      how many smaller pieces replace one
//   ratio      how much smaller they are
//   kinds      { pieces, center, radius } of every kind of piece, with the disc that holds it
//   root       the pieces of generation `firstGeneration`: for edges those between the ends
//              given by curveFrame(), for cells relative to the whole square
//   closed     whether the line comes back to its start
export function curveTable(name) {
  if (tables.has(name)) return tables.get(name);
  const curve = curveRules[name];
  const letters = Object.keys(curve.rules);
  const edges = curve.draw.includes(letters[0]);
  const withKind = (pieces) => pieces.map(({ letter, start, turn }) => ({ kind: letters.indexOf(letter), start, turn }));
  const kinds = letters.map((letter) => ({ pieces: withKind(piecesOf(curve.rules[letter], curve, edges)) }));
  if (edges) findDiscs(kinds);
  // A cell and everything inside it lie within the circle through its corners.
  else for (const kind of kinds) Object.assign(kind, { center: [0, 0], radius: Math.SQRT1_2 });
  const table = {
    edges, kinds, count: kinds[0].pieces.length, ratio: Math.hypot(...kinds[0].pieces[0].turn),
    root: edges ? [...curve.start].filter((letter) => curve.rules[letter]).map((letter) => ({ kind: letters.indexOf(letter) }))
      : withKind(piecesOf(curve.start, curve, false)),
    firstGeneration: curve.offset ?? 0, closed: Boolean(curve.closed),
  };
  tables.set(name, table);
  return table;
}

const frames = new Map();

// How the pieces of the root lie in the coordinates of getExhibitPath(), as [x, y, dx, dy]:
// the start and the vector of an edge, or the center and the side of a cell. Also the size of
// the bounding box of this generation.
export function curveFrame(name, generation) {
  const key = `${name}:${generation}`;
  if (frames.has(key)) return frames.get(key);
  const { edges, root, count, ratio, firstGeneration } = curveTable(name);
  const path = getExhibitPath(name, generation);
  let width = 0, height = 0;
  for (const [x, y] of path) {
    width = Math.max(width, 2 * Math.abs(x));
    height = Math.max(height, 2 * Math.abs(y));
  }
  let pieces;
  if (edges) {
    const length = count ** (generation - firstGeneration);
    pieces = root.map((_, index) => {
      const [x, y] = path[index * length], [endX, endY] = path[(index + 1) * length];
      return [x, y, endX - x, endY - y];
    });
  } else {
    // The outermost centers are 2 apart, and half a cell lies beyond each of them.
    const cells = Math.round(1 / ratio) ** (generation - firstGeneration) * Math.sqrt(root.length);
    const side = 2 * cells / (cells - 1);
    pieces = root.map(({ start, turn }) => [start[0] * side, start[1] * side, turn[0] * side, turn[1] * side]);
  }
  const frame = { pieces, width, height };
  frames.set(key, frame);
  return frame;
}

// Where a place lies in the coordinates of getExhibitPath() that is given relative to the first
// piece of the root: along it and to its left, in its lengths. The curve turns in its frame with
// every generation, but its smaller and smaller pieces always gather at the same places of it.
export function placeOnCurve(name, generation, along, left) {
  const [x, y, dx, dy] = curveFrame(name, generation).pieces[0];
  return [x + along * dx - left * dy, y + along * dy + left * dx];
}
