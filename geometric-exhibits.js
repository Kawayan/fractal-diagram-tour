const exhibitPaths = new Map();

function getExhibitPath(name, generation) {
  const key = `${name}:${generation}`;
  if (exhibitPaths.has(key)) return exhibitPaths.get(key);
  const points = [[0, 0]];
  let x = 0;
  let y = 0;
  let heading = 0;
  const advance = (angle) => {
    x += Math.cos(heading * angle);
    y += Math.sin(heading * angle);
    points.push([x, y]);
  };
  if (name === 'dragon') {
    for (let i = 1; i <= 2 ** generation; i++) {
      advance(Math.PI / 2);
      heading += (((i & -i) << 1) & i) ? -1 : 1;
    }
  } else {
    const rules = { A: 'A-B--B+A++AA+B-', B: '+A-BB--B-A++A+B' };
    const trace = (letter, depth) => {
      if (letter === '+') heading++;
      else if (letter === '-') heading--;
      else if (!depth) advance(Math.PI / 3);
      else for (const next of rules[letter]) trace(next, depth - 1);
    };
    trace('A', generation);
  }
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const centerX = (bounds[0] + bounds[1]) / 2;
  const centerY = (bounds[2] + bounds[3]) / 2;
  const span = Math.max(bounds[1] - bounds[0], bounds[3] - bounds[2]);
  const path = points.map(([x, y]) => [2 * (x - centerX) / span, 2 * (y - centerY) / span]);
  exhibitPaths.set(key, path);
  return path;
}

export function drawExhibitPath(context, name, options, project, palette, visible) {
  const path = getExhibitPath(name, name === 'dragon' ? options.generation : 5);
  const end = Math.floor((path.length - 1) * options.progress);
  context.lineWidth = 1.25;
  context.strokeStyle = palette[2];
  context.beginPath();
  let penDown = false;
  for (let i = 1; i <= end; i++) {
    const [x1, y1] = project(...path[i - 1]);
    const [x2, y2] = project(...path[i]);
    if (!visible(Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2))) {
      penDown = false;
      continue;
    }
    if (!penDown) context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    penDown = true;
  }
  context.stroke();
}

export function drawPythagorasTree(context, angle, project, factor, palette, visible, preview) {
  const theta = angle * Math.PI / 180;
  const cos = Math.cos(theta);
  const sin = Math.sin(theta);
  const shrink = Math.max(cos, sin);
  const stack = [[-0.23, -1.05, 0.46, 0, 0]];
  const extraDepth = Math.max(0, Math.floor(Math.log2(factor / 600) / 2));
  const maxDepth = (preview ? 8 : 12) + Math.min(4, extraDepth);
  context.save();
  while (stack.length) {
    const [x, y, dx, dy, depth] = stack.pop();
    const size = Math.hypot(dx, dy) * factor;
    if (size < (preview ? 3 : 1.2)) continue;
    const [px, py] = project(x, y);
    const reach = 2 * size / (1 - shrink);
    if (!visible(px - reach, py - reach, px + reach, py + reach)) continue;
    const topX = x - dy;
    const topY = y + dx;
    if (visible(px - size * 1.42, py - size * 1.42, px + size * 1.42, py + size * 1.42)) {
      const a = dx * factor;
      const b = -dy * factor;
      context.fillStyle = palette[1 + Math.min(2, Math.floor(depth / 3))];
      context.setTransform(a, b, b, -a, px, py);
      context.fillRect(0, 0, 1, 1);
    }
    if (depth === maxDepth) continue;
    const leftX = (dx * cos - dy * sin) * cos;
    const leftY = (dy * cos + dx * sin) * cos;
    stack.push([topX, topY, leftX, leftY, depth + 1],
      [topX + leftX, topY + leftY, dx - leftX, dy - leftY, depth + 1]);
  }
  context.restore();
}

export function drawApollonian(context, project, factor, palette, visible, preview) {
  // Store each circle as curvature and curvature times its center.
  const initial = [[-1, 0, 0], [2, -1, 0], [2, 1, 0], [3, 0, 2]];
  const layers = Array.from({ length: 3 }, () => new Path2D());
  const paint = ([k, kx, ky], depth) => {
    const radius = factor / Math.abs(k);
    const [x, y] = project(kx / k, ky / k);
    if (!visible(x - radius, y - radius, x + radius, y + radius)) return;
    const layer = layers[depth % 3];
    layer.moveTo(x + radius, y);
    layer.arc(x, y, radius, 0, 2 * Math.PI);
  };
  for (const circle of initial) paint(circle, 0);
  const stack = [[initial, -1, 0]];
  let examined = 0;
  while (stack.length && examined++ < 120000) {
    const [quad, last, depth] = stack.pop();
    const sum = quad.reduce(([a, b, c], [k, kx, ky]) => [a + k, b + kx, c + ky], [0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      if (i === last) continue;
      const next = sum.map((value, j) => 2 * value - 3 * quad[i][j]);
      const k = next[0];
      if (k <= 0 || factor / k < (preview ? 2.1 : 0.85)) continue;
      const others = quad.filter((_, j) => j !== i);
      if (others.every(([bend]) => bend > 0)) {
        // The descendants of an inner gap stay within its three circle centers.
        const centers = others.map(([bend, kx, ky]) => project(kx / bend, ky / bend));
        const xs = centers.map(([x]) => x);
        const ys = centers.map(([, y]) => y);
        if (!visible(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys))) continue;
      }
      paint(next, depth + 1);
      if (depth >= 512) continue;
      const following = quad.slice();
      following[i] = next;
      stack.push([following, i, depth + 1]);
    }
  }
  for (const [index, layer] of layers.entries()) {
    context.strokeStyle = palette[index + 1];
    context.stroke(layer);
  }
}
