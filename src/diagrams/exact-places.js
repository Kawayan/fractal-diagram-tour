import { viewUnit } from '../view/classic-view.js';

// Places that a view can close in on without an end. A place that is only rounded to fixed point
// lies next to its figure, so there would be nothing left to see at some depth. These lie on it.

// The point of the Takagi curve that lies `x` to the right of the middle of its graph.
export function takagiPoint(x) {
  let place = x + viewUnit / 2n, y = -viewUnit / 3n;
  for (let wave = 0n; wave < 48n; wave++) {
    y += (place < viewUnit - place ? place : viewUnit - place) >> wave;
    place = 2n * place % viewUnit;
  }
  // All further waves have the same height there, a third of their width, and add up to two units.
  return [x, place ? y + 2n : y];
}

// The point of the Sierpiński triangle that lies in the upper, the left and the right one of
// three smaller triangles in turn, so that a view meets holes on all sides on the way to it. The
// last steps lead to a point on an edge, a sixth of the size of its triangle off the center.
export function trianglePoint() {
  const directions = [[0n, 1n], [-1n, -1n], [1n, -1n]], steps = 46;
  const rest = -viewUnit / 6n >> BigInt(steps);
  let x = rest, y = rest;
  for (let step = 0; step < steps; step++) {
    const [right, up] = directions[step % 3], distance = viewUnit >> BigInt(step + 2);
    x += right * distance;
    y += up * distance;
  }
  return [x, y];
}
