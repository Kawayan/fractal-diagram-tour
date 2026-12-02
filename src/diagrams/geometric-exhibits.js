const exhibitPaths = new Map();

const hilbertRules = { A: '+BF-AFA-FB+', B: '-AF+BFB+FA-' };
const curveRules = {
  gosper: { start: 'A', angle: Math.PI / 3, rules: { A: 'A-B--B+A++AA+B-', B: '+A-BB--B-A++A+B' }, draw: 'AB' },
  hilbert: { start: 'A', angle: Math.PI / 2, rules: hilbertRules, draw: 'F' },
  moore: { start: 'AFA+F+AFA', angle: Math.PI / 2, rules: { A: '-BF+AFA+FB-', B: '+AF-BFB-FA+' }, draw: 'F', offset: 1, close: true },
  peano: { start: 'A', angle: Math.PI / 2, rules: { A: 'AFBFA+F+BFAFB-F-AFBFA', B: 'BFAFB-F-AFBFA+F+BFAFB' }, draw: 'F' },
  levy: { start: 'F', angle: Math.PI / 4, rules: { F: '+F--F+' }, draw: 'F' },
  kochline: { start: 'F', angle: Math.PI / 3, rules: { F: 'F+F--F+F' }, draw: 'F' },
  terdragon: { start: 'F', angle: 2 * Math.PI / 3, rules: { F: 'F+F-F' }, draw: 'F' },
  arrowhead: { start: 'A', angle: Math.PI / 3, rules: { A: 'B-A-B', B: 'A+B+A' }, draw: 'AB' },
  minkowski: { start: 'F', angle: Math.PI / 2, rules: { F: 'F+F-F-FF+F+F-F' }, draw: 'F' },
  kochisland: { start: 'F+F+F+F', angle: Math.PI / 2, rules: { F: 'F-F+F+FFF-F-F+F' }, draw: 'F' },
};

export function getExhibitPath(name, generation) {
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
    const { start, angle, rules, draw, offset = 0, close } = curveRules[name];
    const trace = (letter, depth) => {
      if (letter === '+') heading++;
      else if (letter === '-') heading--;
      else if (depth && rules[letter]) {
        for (const next of rules[letter]) trace(next, depth - 1);
      } else if (draw.includes(letter)) advance(angle);
    };
    for (const letter of start) trace(letter, generation - offset);
    if (close) points.push(points[0]);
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
  const path = getExhibitPath(name, options.generation);
  const end = (path.length - 1) * options.progress;
  context.lineWidth = 1.25;
  context.strokeStyle = palette[2];
  context.beginPath();
  let penDown = false;
  for (let i = 1; i <= Math.ceil(end); i++) {
    const [x1, y1] = project(...path[i - 1]);
    const [nextX, nextY] = project(...path[i]);
    const fraction = Math.min(1, end - i + 1);
    const x2 = x1 + (nextX - x1) * fraction;
    const y2 = y1 + (nextY - y1) * fraction;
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

export function drawCantorDust(context, project, factor, palette, visible) {
  const stack = [[-1, 1, 2, 0]];
  context.fillStyle = palette[2];
  context.beginPath();
  while (stack.length) {
    const [x, y, size, depth] = stack.pop();
    const [left, top] = project(x, y);
    const pixels = size * factor;
    if (!visible(left, top, left + pixels, top + pixels)) continue;
    if (pixels < 3 || depth === 15) {
      context.rect(left, top, Math.max(1, pixels), Math.max(1, pixels));
      continue;
    }
    const third = size / 3;
    for (const dx of [0, 2]) for (const dy of [0, 2]) {
      stack.push([x + dx * third, y - dy * third, third, depth + 1]);
    }
  }
  context.fill();
}

const plantPaths = new Map();

function plantBranches(preset) {
  if (plantPaths.has(preset)) return plantPaths.get(preset);
  const { rules, angle, generation } = [
    { rules: { X: 'F+[[X]-X]-F[-FX]+X', F: 'FF' }, angle: 25, generation: 5 },
    { rules: { X: 'F[+X]F[-X]+X', F: 'FF' }, angle: 17, generation: 5 },
    { rules: { X: 'F[-X]F[+FX]+X', F: 'F+F-' }, angle: 29, generation: 5 },
  ][preset];
  const stack = [];
  const segments = [];
  let x = 0, y = 0, direction = Math.PI / 2;
  let minX = 0, maxX = 0, minY = 0, maxY = 0;
  const turn = angle * Math.PI / 180;
  const walk = (symbol, remaining) => {
    if (remaining && rules[symbol]) {
      for (const next of rules[symbol]) walk(next, remaining - 1);
    } else if (symbol === '+') direction += turn;
    else if (symbol === '-') direction -= turn;
    else if (symbol === '[') stack.push([x, y, direction]);
    else if (symbol === ']') [x, y, direction] = stack.pop();
    else if (symbol === 'F') {
      const nextX = x + Math.cos(direction), nextY = y + Math.sin(direction);
      segments.push([x, y, nextX, nextY]);
      [x, y] = [nextX, nextY];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  };
  walk('X', generation);
  const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
  const scale = 2 / Math.max(maxX - minX, maxY - minY);
  const branches = segments.map(([x1, y1, x2, y2]) =>
    [(x1 - centerX) * scale, (y1 - centerY) * scale, (x2 - centerX) * scale, (y2 - centerY) * scale]);
  plantPaths.set(preset, branches);
  return branches;
}

export function drawPlant(context, preset, project, palette, visible) {
  context.strokeStyle = palette[2];
  context.lineWidth = 1.5;
  context.beginPath();
  for (const [x1, y1, x2, y2] of plantBranches(preset)) {
    const a = project(x1, y1), b = project(x2, y2);
    if (!visible(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]))) continue;
    context.moveTo(...a);
    context.lineTo(...b);
  }
  context.stroke();
}

export function drawPenrose(context, mode, project, visible, palette, preview) {
  const golden = 2 / (1 + Math.sqrt(5));
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const halfAngle = Math.PI / 5;
  const dartSide = 4.4;
  const dartTip = [-dartSide * Math.cos(halfAngle) / 2, 0];
  const dartCorner = [dartTip[0] + dartSide * Math.cos(halfAngle), dartSide * Math.sin(halfAngle)];
  const stack = mode
    ? [[false, dartTip, [dartCorner[0], -dartCorner[1]], 1, 7], [false, dartTip, dartCorner, -1, 7]]
    : [[false, [-3.5, 0], [3.5, 0], -1, 7], [false, [-3.5, 0], [3.5, 0], 1, 7]];
  const fills = [new Path2D(), new Path2D()];
  const edges = new Path2D();
  while (stack.length) {
    const [tall, a, b, side, depth] = stack.pop();
    const angle = (tall ? 2 : 1) * Math.PI / 5;
    const length = tall ? 1 + golden : golden;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const cos = length * Math.cos(angle), sin = side * length * Math.sin(angle);
    const c = [a[0] + dx * cos - dy * sin, a[1] + dx * sin + dy * cos];
    const [pa, pb, pc] = [project(...a), project(...b), project(...c)];
    if (!visible(Math.min(pa[0], pb[0], pc[0]) - 1, Math.min(pa[1], pb[1], pc[1]) - 1,
      Math.max(pa[0], pb[0], pc[0]) + 1, Math.max(pa[1], pb[1], pc[1]) + 1)) continue;
    if (depth === 0 || (preview && depth <= 2)) {
      const fill = fills[Number(tall)];
      // Use the same winding for both halves, and omit the internal mirror edge.
      fill.moveTo(...pa);
      fill.lineTo(...(side > 0 ? pb : pc));
      fill.lineTo(...(side > 0 ? pc : pb));
      fill.closePath();
      edges.moveTo(...(mode ? pa : pb));
      edges.lineTo(...(mode ? pb : pc));
      edges.lineTo(...(mode ? pc : pa));
    } else if (!mode && !tall) {
      stack.push([false, mix(a, b, golden), a, -side, depth - 1], [false, b, c, side, depth - 1],
        [true, c, mix(a, c, golden), side, depth - 1]);
    } else if (!mode) {
      stack.push([false, a, c, -side, depth - 1], [true, b, mix(b, c, 1 - golden), side, depth - 1]);
    } else if (!tall) {
      stack.push([false, b, c, side, depth - 1], [true, c, mix(a, b, golden), -side, depth - 1]);
    } else {
      const split = mix(c, a, golden);
      stack.push([false, c, split, side, depth - 1], [true, split, a, side, depth - 1],
        [true, split, mix(b, c, golden), -side, depth - 1]);
    }
  }
  context.fillStyle = palette[1];
  context.fill(fills[0]);
  context.fillStyle = palette[2];
  context.fill(fills[1]);
  context.strokeStyle = palette[0];
  context.lineWidth = 1;
  context.stroke(edges);
}

export function fordCircle(numerator, denominator) {
  const radius = 1 / denominator ** 2;
  return { x: 2 * numerator / denominator - 1, y: radius - 0.75, radius };
}

export function drawFordCircles(context, project, factor, palette, visible) {
  context.strokeStyle = palette[1];
  context.beginPath();
  context.moveTo(...project(-2, -0.75));
  context.lineTo(...project(2, -0.75));
  context.stroke();
  context.strokeStyle = palette[2];
  context.beginPath();
  // Consecutive fractions in a Farey sequence generate one circle each.
  const limit = Math.min(128, Math.max(1, Math.floor(Math.sqrt(factor * 1.5))));
  let p = 0, q = 1, r = 1, s = limit;
  while (p <= q) {
    const circle = fordCircle(p, q);
    const pixels = circle.radius * factor;
    const [x, y] = project(circle.x, circle.y);
    if (visible(x - pixels, y - pixels, x + pixels, y + pixels)) {
      context.moveTo(x + pixels, y);
      context.arc(x, y, pixels, 0, 2 * Math.PI);
    }
    if (p === q) break;
    const k = Math.floor((limit + q) / s);
    [p, q, r, s] = [r, s, k * r - p, k * s - q];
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
