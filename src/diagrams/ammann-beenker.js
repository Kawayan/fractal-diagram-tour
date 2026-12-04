const diagonal = Math.SQRT1_2;
const inflation = 1 + Math.SQRT2;
const tileSide = inflation ** -3;
const directions = [
  [1, 0], [diagonal, diagonal], [0, 1], [-diagonal, diagonal],
  [-1, 0], [-diagonal, -diagonal], [0, -1], [diagonal, -diagonal],
];
const rhombus = [[0, 0], [1, 0], [1 + diagonal, diagonal], [diagonal, diagonal]];
const halfSquare = [[0, 0], [0, 1], [1, 1]];

// Frettlöh, Self-dual tilings with respect to star-duality, §3.2, Fig. 5 (left).
// Each row specifies the child, rotation in eighth turns, reflection, and
// translation as a sum of unit directions in the inflated parent.
const rhombusRule = [
  [rhombus, 4, false, [0, 1]],
  [rhombus, 1, true, [0, 1, 2, 7]],
  [rhombus, 7, true, [0, 1, 2]],
  [halfSquare, 2, true, [1]],
  [halfSquare, 3, false, [0, 1, 1, 2, 7]],
  [halfSquare, 6, true, [0, 0, 1, 2, 7]],
  [halfSquare, 7, false, [0]],
];
const halfSquareRule = [
  [rhombus, 0, false, [1, 2]],
  [rhombus, 2, false, [1]],
  [halfSquare, 5, false, [1, 3]],
  [halfSquare, 6, true, [0, 1, 2]],
  [halfSquare, 3, false, [1, 1, 2]],
];

function rotate([x, y], [cos, sin]) {
  return [cos * x - sin * y, sin * x + cos * y];
}

function childTemplates(rule) {
  return rule.map(([shape, turn, reflected, offset]) => {
    let tx = 0, ty = 0;
    for (const direction of offset) {
      tx += directions[direction][0];
      ty += directions[direction][1];
    }
    return shape.map(([x, y]) => {
      const [rx, ry] = rotate([x, reflected ? -y : y], directions[turn]);
      return [(rx + tx) / inflation, (ry + ty) / inflation];
    });
  });
}

const rhombusChildren = childTemplates(rhombusRule);
const halfSquareChildren = childTemplates(halfSquareRule);

export function subdivideAmmannBeenker([origin, second, third, fourth]) {
  const templates = fourth ? rhombusChildren : halfSquareChildren;
  const xTip = fourth ? second : third;
  const yTip = fourth ?? second;
  const [ox, oy] = origin;
  const xx = xTip[0] - ox, xy = xTip[1] - oy;
  const yx = yTip[0] - ox, yy = yTip[1] - oy;
  return templates.map((tile) => tile.map(([x, y]) => {
    const u = fourth ? x - y : x;
    const v = fourth ? y / diagonal : y - x;
    return [ox + u * xx + v * yx, oy + u * xy + v * yy];
  }));
}

export const ammannBeenkerSeed = directions.map((direction) => rhombus.map((point) => rotate(point, direction)));

function pointKey([x, y]) {
  return `${Math.round(x * 1e9)},${Math.round(y * 1e9)}`;
}

function diagonalKey([a, , c]) {
  return [pointKey(a), pointKey(c)].sort().join(':');
}

// Half squares are paired by their common hypotenuse, including across sections.
// Only triangles on the outer edge of the patch can lack a partner.
function buildSections() {
  const sections = ammannBeenkerSeed.flatMap(subdivideAmmannBeenker).map((tile) => ({
    tile, polygons: [],
    bounds: [Infinity, -Infinity, -Infinity, Infinity],
  }));
  const halves = new Map();

  function append(section, polygon, kind) {
    const bounds = [Infinity, -Infinity, -Infinity, Infinity];
    let sumX = 0, sumY = 0;
    for (const [x, y] of polygon) {
      sumX += x;
      sumY += y;
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.max(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.min(bounds[3], y);
    }
    section.polygons.push({ polygon, kind, bounds, cx: sumX / polygon.length, cy: sumY / polygon.length });
    section.bounds[0] = Math.min(section.bounds[0], bounds[0]);
    section.bounds[1] = Math.max(section.bounds[1], bounds[1]);
    section.bounds[2] = Math.max(section.bounds[2], bounds[2]);
    section.bounds[3] = Math.min(section.bounds[3], bounds[3]);
  }

  for (const section of sections) {
    for (const tile of subdivideAmmannBeenker(section.tile).flatMap(subdivideAmmannBeenker)) {
      if (tile.length === 4) {
        append(section, tile, 0);
        continue;
      }
      const key = diagonalKey(tile);
      const other = halves.get(key);
      if (other) {
        append(other.section, [...other.tile, tile[1]], 1);
        halves.delete(key);
      } else {
        halves.set(key, { section, tile });
      }
    }
  }
  for (const { section, tile } of halves.values()) append(section, tile, 1);
  return sections;
}

let sections;

export function drawAmmannBeenker(context, project, visible, palette) {
  sections ??= buildSections();
  const [originX, originY] = project(0, 0);
  const [unitX, unitY] = project(1, 1);
  const scale = unitX - originX;
  // Keep adjacent tiles distinct with a thin screen-space gap between fills.
  const shrink = Math.min(0.14, 1 / (scale * tileSide));
  const fills = [new Path2D(), new Path2D()];
  const inside = ([left, top, right, bottom]) => {
    const [x1, y1] = project(left, top);
    const [x2, y2] = project(right, bottom);
    return visible(x1 - 1, y1 - 1, x2 + 1, y2 + 1);
  };
  for (const section of sections) {
    if (!inside(section.bounds)) continue;
    for (const { polygon, kind, bounds, cx, cy } of section.polygons) {
      if (!inside(bounds)) continue;
      const path = fills[kind];
      const [x0, y0] = polygon[0];
      path.moveTo(x0 + shrink * (cx - x0), y0 + shrink * (cy - y0));
      for (let vertex = 1; vertex < polygon.length; vertex++) {
        const [x, y] = polygon[vertex];
        path.lineTo(x + shrink * (cx - x), y + shrink * (cy - y));
      }
      path.closePath();
    }
  }
  context.save();
  context.transform(scale, 0, 0, unitY - originY, originX, originY);
  for (const [kind, fill] of fills.entries()) {
    context.fillStyle = palette[kind];
    context.fill(fill);
  }
  context.restore();
}
