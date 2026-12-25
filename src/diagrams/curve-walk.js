import { smooth } from './smooth.js';

// Follows a curve from its table of smaller copies (see curve-rules.js) down to any depth, but
// only where it is on screen.

// Which generations to draw when the figure is 2^`zoom` times the size of the picture: `grown`
// whole generations more than the chosen one and `growth` of the next, from 0 to 1. They are
// counted by the size of the figure relative to the picture, so a view shows the same lines on
// every screen: about `density` segments across. The chosen generation itself stays as it is
// while the whole figure is in view. The next one grows in quickly, so that a view at rest
// seldom shows a shape between two generations. A generation is `ratio` times as large as the last.
// Shortly before it starts, `readiness` goes from 0 to 1: its vertices are going to appear next
// to those of the last one, which cannot be rounded any more by then.
export function grownGenerations(zoom, ratio, generation, density) {
  const halvings = -Math.log2(ratio);
  const wanted = (Math.log2(density) + zoom) / halvings - generation;
  const extra = Math.max(0, Math.min(wanted, 2 * zoom / halvings));
  const grown = Math.floor(extra);
  let growth = smooth((extra - grown - 0.44) / 0.14);
  // Browsers leave notches in a line whose vertices are thousandths of a pixel apart.
  if (growth < 0.002) growth = 0;
  return { grown, growth, readiness: growth ? 0 : smooth((extra - grown - 0.34) / 0.1) };
}

// The smaller copies of every kind of piece in one list, `count` for each kind: four numbers
// for the start and the turn. With `grows` below 1 they are still on their way: smaller edges
// bulge out of the straight line between the two ends, smaller cells move away from the center.
function placeCopies({ edges, kinds, count }, grows) {
  const copies = new Float64Array(4 * count * kinds.length);
  kinds.forEach(({ pieces }, kind) => pieces.forEach(({ start, turn }, index) => {
    const along = edges ? (1 - grows) / count : 0;
    const startA = start[0] * grows + along * index, startB = start[1] * grows;
    const [nextA, nextB] = pieces[index + 1]?.start ?? [1, 0];
    copies.set(edges
      ? [startA, startB, nextA * grows + along * (index + 1) - startA, nextB * grows - startB]
      : [startA, startB, turn[0], turn[1]], 4 * (count * kind + index));
  }));
  return copies;
}

// Passes the visible part of a curve to a pen, vertex by vertex:
//   pen.from(x, y)              the line starts halfway from here to the next vertex
//   pen.vertex(x, y, position)  the next vertex, with its position on the color gradient (0 to 1)
//   pen.end()                   the line stops at its last vertex
//   pen.lift()                  the line stops halfway to its last vertex
//   pen.skip(x, y)              the line passes this place outside of the picture
//
// The arguments, with lengths in canvas pixels and y pointing down:
//   table      curveTable(name)
//   roots      [x, y, dx, dy] of its root pieces
//   depth      how often the root pieces are replaced, and `growth` of one more time
//   progress   the share of the line that is drawn
//   octave     Generations after which the colors repeat at a smaller scale. Within a cell of
//              this size they run from the first to the last color, and back in the next cell.
//   octaves    which of these scales to show, blending from one to the next
// Returns where the pen stopped if it did so on screen before the end.
export function walkCurve({ table, roots, depth, growth, progress, octave, octaves, width, height, margin }, pen) {
  const { edges, kinds, count, ratio, root, firstGeneration, closed } = table;
  const deepest = growth ? depth + 1 : depth;
  const exact = placeCopies(table, 1), growing = placeCopies(table, growth);
  const kindOf = kinds.flatMap(({ pieces }) => pieces.map(({ kind }) => kind));

  // Colors: `scale` is the present octave, and its cells are the pieces at `octaveDepth`.
  const scale = Math.floor(octaves), blend = smooth(octaves - scale);
  const octaveDepth = scale ? scale * octave - firstGeneration : -1;
  const cells = scale ? count ** octave : roots.length * count ** (octave - firstGeneration);
  const oddCount = Boolean(count & 1), oddCells = Boolean(scale && cells & 1);
  function positionAt(offset, odd) {
    const whole = scale ? odd ? 1 - offset : offset : closed ? 1 - Math.abs(2 * offset - 1) : offset;
    if (!blend) return whole;
    const finer = offset * cells, cell = Math.min(cells - 1, Math.floor(finer));
    const back = oddCells ? Boolean(cell & 1) !== odd : Boolean(cell & 1);
    return (1 - blend) * whole + blend * (back ? 1 - finer + cell : finer - cell);
  }

  let drawing = false, done = false, tip;
  // The last vertex, and how far the pen gets on the way from there to the next one.
  let lastX = 0, lastY = 0, onward = 1;

  function vertex(x, y, position) {
    pen.vertex(x, y, position);
    drawing = true;
  }
  function end() {
    if (drawing) pen.end();
    drawing = false;
  }
  function stop(x, y, position) {
    vertex(x, y, position);
    end();
    tip = { x, y, position };
    done = true;
  }

  // The pieces on the way down to the present one, by level: the start or center, the vector,
  // the place in the color cell, and where the pen stops as a share of the piece, which is 0
  // at its start and 1 or more behind it. Kept in arrays because numbers with a fraction are
  // slow to pass from call to call.
  const levels = deepest + 1;
  const xs = new Float64Array(levels), ys = new Float64Array(levels);
  const dxs = new Float64Array(levels), dys = new Float64Array(levels);
  const offsets = new Float64Array(levels), rests = new Float64Array(levels);
  // Also by level: the length of a piece and its share of a color cell.
  const longest = Math.hypot(roots[0][2], roots[0][3]);
  const lengths = Float64Array.from({ length: levels }, (_, level) => longest * ratio ** level);
  const shares = Float64Array.from({ length: levels }, (_, level) =>
    count ** ((scale ? octaveDepth : 0) - level) / (scale ? 1 : roots.length));
  const discs = Float64Array.from(kinds.flatMap(({ center, radius }) => [...center, radius]));

  function leaf(odd) {
    const x = xs[deepest], y = ys[deepest], rest = rests[deepest], offset = offsets[deepest], share = shares[deepest];
    if (edges) {
      const part = Math.min(1, rest), endX = x + dxs[deepest] * part, endY = y + dys[deepest] * part;
      if (!drawing) vertex(x, y, positionAt(offset, odd));
      if (part < 1) stop(endX, endY, positionAt(offset + share * part, odd));
      else vertex(endX, endY, positionAt(offset + share, odd));
      return;
    }
    const position = positionAt(offset + share / 2, odd);
    if (onward < 1 && drawing) {
      stop(lastX + (x - lastX) * onward, lastY + (y - lastY) * onward, position);
      return;
    }
    vertex(x, y, position);
    lastX = x;
    lastY = y;
    onward = Math.min(1, rest);
  }

  // Follows the present piece of a level. Its colors run the other way if `odd`. `inside` says
  // that all of it is known to be on screen.
  function visit(kind, level, odd, inside) {
    const rest = rests[level];
    // The pen may stop on the way to the first cell in here, which then has to be found.
    if (rest < 0 ? edges || !drawing : rest === 0 && edges && progress > 0) {
      end();
      done = true;
      return;
    }
    const x = xs[level], y = ys[level], dx = dxs[level], dy = dys[level];
    if (!inside) {
      const centerA = discs[3 * kind], centerB = discs[3 * kind + 1], reach = discs[3 * kind + 2] * lengths[level] + margin;
      const discX = x + centerA * dx + centerB * dy, discY = y + centerA * dy - centerB * dx;
      if (discX + reach < 0 || discX - reach > width || discY + reach < 0 || discY - reach > height) {
        end();
        pen.skip(x, y);
        return;
      }
      inside = discX - reach > 0 && discX + reach < width && discY - reach > 0 && discY + reach < height;
    }
    if (level === octaveDepth) offsets[level] = 0;
    if (level === deepest) {
      leaf(odd);
      return;
    }
    const copies = level === depth ? growing : exact;
    const next = level + 1, offset = offsets[level], share = shares[next];
    for (let index = 0; index < count && !done; index++) {
      const copy = count * kind + index;
      const a = copies[4 * copy], b = copies[4 * copy + 1], c = copies[4 * copy + 2], d = copies[4 * copy + 3];
      xs[next] = x + a * dx + b * dy;
      ys[next] = y + a * dy - b * dx;
      dxs[next] = c * dx + d * dy;
      dys[next] = c * dy - d * dx;
      rests[next] = rest * count - index;
      offsets[next] = offset + share * index;
      visit(kindOf[copy], next, level < octaveDepth ? oddCount ? Boolean(index & 1) !== odd : Boolean(index & 1) : odd, inside);
    }
  }

  // The first or the last vertex of a curve through cells.
  function endOf(last) {
    const index = last ? count - 1 : 0;
    let { kind } = root.at(last ? -1 : 0);
    let [x, y, dx, dy] = roots.at(last ? -1 : 0);
    for (let level = 0; level < deepest; level++) {
      const [a, b, c, d] = (level === depth ? growing : exact).subarray(4 * (count * kind + index));
      x += a * dx + b * dy;
      y += a * dy - b * dx;
      [dx, dy] = [c * dx + d * dy, c * dy - d * dx];
      kind = kindOf[count * kind + index];
    }
    return [x, y];
  }

  // The pen passes all the edges, or all the steps from cell to cell. An open line has one
  // step less than cells.
  const reached = edges || closed ? progress : progress * (1 - 1 / (roots.length * count ** deepest));
  if (closed && !edges && progress === 1) {
    pen.from(...endOf(true));
    drawing = true;
  }
  for (let index = 0; index < roots.length && !done; index++) {
    [xs[0], ys[0], dxs[0], dys[0]] = roots[index];
    rests[0] = reached * roots.length - index;
    offsets[0] = index / roots.length;
    visit(root[index].kind, 0, Boolean(index & 1), false);
  }
  if (closed && !edges && !done && drawing) {
    // The step from the last cell back to the first.
    const [x, y] = endOf(false), position = positionAt(shares[deepest] / 2, false);
    if (onward < 1) stop(lastX + (x - lastX) * onward, lastY + (y - lastY) * onward, position);
    else {
      vertex(x, y, position);
      pen.lift();
      drawing = false;
    }
  }
  end();
  return tip;
}
