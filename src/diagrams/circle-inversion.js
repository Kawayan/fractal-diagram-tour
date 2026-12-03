const offset = Math.sqrt(3) / 2;
const seedCircles = [
  { x: 0, y: 0.75, radius: 0.84 },
  { x: offset, y: -0.75, radius: 0.84 },
  { x: -offset, y: -0.75, radius: 0.84 },
];

export function invertCircle(circle, mirror) {
  const dx = circle.x - mirror.x, dy = circle.y - mirror.y;
  const gap = dx * dx + dy * dy - circle.radius ** 2;
  // All input disks in this construction exclude the inversion center.
  if (gap <= 0) throw new RangeError('The disk contains the inversion center');
  const scale = mirror.radius ** 2 / gap;
  return { x: mirror.x + scale * dx, y: mirror.y + scale * dy, radius: scale * circle.radius };
}

export function circleInversionLevels() {
  let groups = seedCircles.map((circle) => [circle]);
  const levels = [groups.flat()];
  for (let depth = 1; depth <= 8; depth++) {
    // Each group consists of disks inside its outermost mirror. Skip that
    // mirror when prepending an inversion because identical neighbors cancel.
    groups = seedCircles.map((mirror, index) => groups.flatMap((circles, outermost) =>
      outermost === index ? [] : circles.map((circle) => invertCircle(circle, mirror))));
    levels.push(groups.flat());
  }
  return levels;
}

let levels;

export function drawCircleInversion(context, project, factor, palette, visible) {
  levels ??= circleInversionLevels();
  const paths = [new Path2D(), new Path2D(), new Path2D()];
  for (const [depth, circles] of levels.entries()) {
    const path = paths[depth % paths.length];
    for (const circle of circles) {
      const radius = circle.radius * factor;
      if (radius < 0.7) continue;
      const [x, y] = project(circle.x, circle.y);
      const margin = radius + 1;
      if (!visible(x - margin, y - margin, x + margin, y + margin)) continue;
      path.moveTo(x + radius, y);
      path.arc(x, y, radius, 0, 2 * Math.PI);
    }
  }
  context.lineWidth = 1;
  for (const [index, path] of paths.entries()) {
    context.strokeStyle = palette[index + 1];
    context.stroke(path);
  }
}
