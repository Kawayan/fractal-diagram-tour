// The branches of the bifurcation diagram: closed cycles of the logistic map x → r x (1 − x),
// with their slopes by r and the forks where they double their length.

const newtonSteps = 6;

// The closed cycle next to a start: a point, its slope by r, and how much a small distance
// grows over one turn. Newton's method finds it whether it is stable or not.
function closeCycle(r, start, period) {
  let x = start, slope, stretch, error;
  for (let attempt = 0; attempt < newtonSteps; attempt++) {
    let y = x;
    slope = 0;
    stretch = 1;
    for (let i = 0; i < period; i++) {
      const factor = r * (1 - 2 * y);
      slope = factor * slope + y * (1 - y);
      stretch *= factor;
      y = r * y * (1 - y);
    }
    // The slope is the one for which the cycle stays closed.
    error = (y - x) / (1 - stretch);
    x += error;
    slope /= 1 - stretch;
  }
  return { x, slope, stretch, error };
}

// Close to a fork, orbits take almost forever to settle. There the cycle that has just
// become unstable leads to the stable one of twice the length around it.
export function cycleAtFork(r, spread, start) {
  let y = start;
  for (let period = 1; period <= 32; period++) {
    y = r * y * (1 - y);
    if (Math.abs(y - start) > 0.03) continue;
    const { x, slope, stretch, error } = closeCycle(r, start, period);
    if (!(Math.abs(error) < 1e-9 && Math.abs(x - start) < 0.05 && stretch > -1.2 && stretch < 0)) continue;
    // A window narrower than the spread gives way to the chaos around it.
    if (!(Math.abs(closeCycle(r + spread, x + slope * spread, period).stretch - stretch) < 1)) return undefined;
    if (stretch > -1) return cyclePoints(r, spread, x, period);
    const twin = twinAround(r, x, period), pair = twin && closeCycle(r, twin, 2 * period);
    if (!pair || Math.abs(pair.stretch) < 1) return cyclePoints(r, spread, twin ?? x, twin ? 2 * period : period);
  }
}

// The point above an unstable x that comes back after two turns. Nearer points move away
// from x and farther ones towards it.
function twinAround(r, x, period) {
  const movesAway = (distance) => {
    let y = x + distance;
    for (let i = 0; i < 2 * period; i++) y = r * y * (1 - y);
    return y - x > distance;
  };
  let near = 3e-6; // nearer, rounding would decide
  if (!movesAway(near)) return undefined;
  while (near < 0.1 && movesAway(2 * near)) near *= 2;
  let far = 2 * near;
  for (let i = 0; i < 40; i++) {
    const middle = (near + far) / 2;
    if (movesAway(middle)) near = middle;
    else far = middle;
  }
  return x + near;
}

// Four numbers for each point of a cycle: x, its slope by r, and the stretch of x that the
// branch covers within `spread` right after it forked, where the slope is without limit.
export function cyclePoints(r, spread, start, period) {
  let { x, slope } = closeCycle(r, start, period);
  const points = new Float64Array(4 * period);
  for (let i = 0; i < period; i++) {
    points.set([x, slope, x, x], 4 * i);
    slope = r * (1 - 2 * x) * slope + x * (1 - x);
    x = r * x * (1 - x);
  }
  if (period % 2 === 0) openForks(points, spread);
  return points;
}

// Two branches part from their middle like ±√(r − r₀), so their distance and its slope tell
// how far away the fork at r₀ is.
function openForks(points, spread) {
  const half = points.length / 2;
  for (let i = 0; i < half; i += 4) {
    const twin = i + half, middle = (points[i] + points[twin]) / 2, reach = (points[i] - points[twin]) / 2;
    const slope = points[i + 1] - points[twin + 1], since = reach / slope;
    if (!(Math.abs(since) < 2.2 * spread)) continue;
    // At the fork itself, rounding may put the twins the wrong way round.
    const furthest = since > 0 ? reach * Math.sqrt(1 + spread / since) : 0;
    points[i + 1] -= slope / 2;
    points[twin + 1] += slope / 2;
    for (const [at, side] of [[i, furthest], [twin, -furthest]]) {
      points[at + 2] = Math.min(middle, middle + side);
      points[at + 3] = Math.max(middle, middle + side);
    }
  }
}
