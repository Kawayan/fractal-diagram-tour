// Each triple lists the right-angle vertex, then the short- and long-leg tips.
// The reference parent is [[4, 2], [5, 0], [0, 0]], as in the pinwheel substitution.
const subdivision = [
  [[2, 0], [2, 1], [0, 0]],
  [[4, 0], [5, 0], [4, 2]],
  [[4, 1], [4, 2], [2, 1]],
  [[2, 0], [2, 1], [4, 0]],
  [[4, 1], [4, 0], [2, 1]],
];

export function subdividePinwheel([right, short, long]) {
  const sx = short[0] - right[0], sy = short[1] - right[1];
  const lx = long[0] - right[0], ly = long[1] - right[1];
  return subdivision.map((triangle) => triangle.map(([x, y]) => {
    const u = (x - 2 * y) / 5;
    const v = (10 - 2 * x - y) / 10;
    return [right[0] + u * sx + v * lx, right[1] + u * sy + v * ly];
  }));
}

const root = [[1.5, 1], [2.5, -1], [-2.5, -1]];
let sections;

function buildSection([a, b, c]) {
  const bounds = [
    Math.min(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]),
    Math.max(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]),
  ];
  const fills = [new Path2D(), new Path2D(), new Path2D()];
  const edges = new Path2D();

  function append(triangle, depth) {
    if (depth) {
      for (const child of subdividePinwheel(triangle)) append(child, depth - 1);
      return;
    }
    const [right, short, long] = triangle;
    const angle = Math.atan2(long[1] - right[1], long[0] - right[0]);
    const band = Math.floor((angle + Math.PI) * 3 / (2 * Math.PI)) % 3;
    const fill = fills[band];
    fill.moveTo(...right);
    fill.lineTo(...short);
    fill.lineTo(...long);
    fill.closePath();
  }

  append([a, b, c], 3);
  for (const path of fills) edges.addPath(path);
  return { bounds, fills, edges };
}

export function drawPinwheel(context, project, visible, palette) {
  // Cache the paths in world coordinates and skip offscreen second-generation sections.
  sections ??= subdividePinwheel(root).flatMap(subdividePinwheel).map(buildSection);
  const [originX, originY] = project(0, 0);
  const [unitX, unitY] = project(1, 1);
  const scaleX = unitX - originX, scaleY = unitY - originY;
  context.save();
  context.transform(scaleX, 0, 0, scaleY, originX, originY);
  context.strokeStyle = palette[0];
  context.lineWidth = 0.65 / scaleX;
  for (const { bounds: [left, top, right, bottom], fills, edges } of sections) {
    const [x1, y1] = project(left, top);
    const [x2, y2] = project(right, bottom);
    if (!visible(x1 - 1, y1 - 1, x2 + 1, y2 + 1)) continue;
    for (const [index, path] of fills.entries()) {
      context.fillStyle = palette[index + 1];
      context.fill(path);
    }
    context.stroke(edges);
  }
  context.restore();
}
