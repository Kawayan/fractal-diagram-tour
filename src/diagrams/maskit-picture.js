import { renderPixels } from '../rendering/raster/pixel-sampler.js';
import { maskitCenter } from './maskit.js';
import { boundaryIn } from './maskit-boundary.js';
import { lightSteps, linearShadesOf } from './shades.js';
import { smooth } from './smooth.js';

// Draws the Maskit slice as a sky hung with curtains of light over dark leaves. Both come
// from the traces of the words W_{p/q}: from the cusp of p/q, where the trace is 2, rises
// the ray where it is real and larger, and down hangs a leaf around the line where it is
// real and smaller, down to −2. There W_{p/q} is a rotation, so the group is not free.

// Close to exp(−t) for t >= 0, but faster.
function fading(t) {
  const root = 1 / (1 + 0.27 * t), square = root * root;
  return square * square;
}

// The angle of (±x, y) in the upper half plane for x > 0, to a thousandth. This is
// all the light needs, at a fraction of the time of Math.atan2.
function angle(x, y, mirrored) {
  const steep = y > x, t = steep ? x / y : y / x, square = t * t;
  const small = t * (0.9998 + square * (-0.3262 + square * (0.1555 - 0.0437 * square)));
  const turn = steep ? Math.PI / 2 - small : small;
  return mirrored ? Math.PI - turn : turn;
}

// The size of the argument of λ, where λ + 1/λ is the trace and |λ| > 1. The size of the
// square of λ − 1/λ, which is trace² − 4, and |λ|² are left in `measures`: numbers in a
// typed array need no allocation.
const measures = new Float64Array(2);
function turnOf(re, im) {
  const norm = re * re + im * im;
  if (norm > 1000) {
    // λ is the trace itself but for one part in a thousand.
    measures[0] = measures[1] = norm;
    return angle(Math.abs(re), Math.abs(im), re < 0);
  }
  const square = re * re - im * im - 4, double = 2 * re * im, size = Math.sqrt(square * square + double * double);
  // λ is half the sum of the trace and the root of the square, taken with the sign for
  // which it points the same way as the trace.
  const larger = Math.sqrt((size + Math.abs(square)) / 2), smaller = larger ? Math.abs(re * im) / larger : 0;
  const x = square > 0 ? larger : smaller, y = square > 0 ? smaller : larger;
  measures[0] = size;
  const across = Math.abs(re) + x, up = Math.abs(im) + y;
  measures[1] = (across * across + up * up) / 4;
  return angle(across, up, re < 0);
}

// The hue of a slope from 0 to 1: the rising hues of the palette at both ends, and the falling
// ones in the middle.
const hueSteps = 1024;
const hues = Float64Array.from({ length: hueSteps + 1 }, (_, index) => 0.5 - 0.5 * Math.cos(2 * Math.PI * index / hueSteps));

// Goes up to `count` rays along a row whose traces x satisfy x(n + 1) = t x(n) − x(n − 1), from
// x(0) and x(−1), but not past the point: the last trace must keep the sign of its imaginary
// part. Leaves the last trace and the one before it in `row`, both with their derivatives,
// and returns the number of rays.
//
// With t = 2 cosh θ the row is x(n) = S(n + 1) x(0) − S(n) x(−1) for S(n) = sinh nθ / sinh θ.
export const row = new Float64Array(8);
export function passBy(fr, fi, fu, fv, br, bi, bu, bv, tr, ti, tu, tv, count) {
  // The square of sinh θ, free of cancellation where t is close to ±2, and its root.
  const squareR = ((tr - 2) * (tr + 2) - ti * ti) / 4, squareI = tr * ti / 2, size = Math.sqrt(squareR * squareR + squareI * squareI);
  const larger = Math.sqrt((size + Math.abs(squareR)) / 2), smaller = squareI / 2 / larger;
  let hr = squareR > 0 ? larger : Math.abs(smaller), hi = squareR > 0 ? smaller : squareI < 0 ? -larger : larger;
  const cr = tr / 2, ci = ti / 2;
  // Of the two roots the one that makes e^θ larger than 1.
  if (hr * cr + hi * ci < 0) {
    hr = -hr;
    hi = -hi;
  }
  const lr = cr + hr, li = ci + hi;
  const growth = 0.5 * Math.log(lr * lr + li * li), turn = Math.atan2(li, lr);
  for (; count > 0; count >>= 1) {
    const grown = count * growth, turned = count * turn;
    // Beyond e^60 all traces are divided by a common factor: only their direction and their
    // ratio to the derivative count.
    const sinh = Math.sinh(Math.min(60, grown)), cosh = Math.sqrt(1 + sinh * sinh), cos = Math.cos(turned), sin = Math.sin(turned);
    const nr = sinh * cos, ni = cosh * sin, Cr = cosh * cos, Ci = sinh * sin;
    const Sr = (nr * hr + ni * hi) / size, Si = (ni * hr - nr * hi) / size;
    // S(n ± 1) = S(n) cosh θ ± cosh nθ.
    const mr = Sr * cr - Si * ci, mi = Sr * ci + Si * cr;
    const Pr = mr + Cr, Pi = mi + Ci, Mr = mr - Cr, Mi = mi - Ci;
    row[1] = Pr * fi + Pi * fr - Sr * bi - Si * br;
    row[5] = Sr * fi + Si * fr - Mr * bi - Mi * br;
    if (row[1] * fi <= 0 || row[5] * fi <= 0) continue;
    row[0] = Pr * fr - Pi * fi - Sr * br + Si * bi;
    row[4] = Sr * fr - Si * fi - Mr * br + Mi * bi;
    // The derivatives of S(n) and cosh nθ in t.
    const er = (count * Cr - mr) / 2, ei = (count * Ci - mi) / 2, square = size * size;
    const dr = (er * squareR + ei * squareI) / square, di = (ei * squareR - er * squareI) / square;
    const middleR = dr * cr - di * ci + Sr / 2, middleI = dr * ci + di * cr + Si / 2, half = count / 2;
    const pr = middleR + half * Sr, pi = middleI + half * Si, qr = middleR - half * Sr, qi = middleI - half * Si;
    // What the row changes by because of x(0) and x(−1), and because of t.
    const alongR = pr * fr - pi * fi - dr * br + di * bi, alongI = pr * fi + pi * fr - dr * bi - di * br;
    const beforeR = dr * fr - di * fi - qr * br + qi * bi, beforeI = dr * fi + di * fr - qr * bi - qi * br;
    row[2] = Pr * fu - Pi * fv - Sr * bu + Si * bv + alongR * tu - alongI * tv;
    row[3] = Pr * fv + Pi * fu - Sr * bv - Si * bu + alongR * tv + alongI * tu;
    row[6] = Sr * fu - Si * fv - Mr * bu + Mi * bv + beforeR * tu - beforeI * tv;
    row[7] = Sr * fv + Si * fu - Mr * bv - Mi * bu + beforeR * tv + beforeI * tu;
    return count;
  }
  return 0;
}

// Half the angle between the two sides of a leaf where they meet at the cusp, and its tangent.
const leafAngle = 0.8, leafSlope = Math.tan(leafAngle);

export function renderMaskit(job, viewport, isCurrent) {
  const { left, top, step } = viewport;
  const locate = boundaryIn(viewport, job.width, job.height);
  const { rising, falling } = linearShadesOf(job.palette);
  const pixel = step * job.dot;

  function pick(light, at, tone, slope) {
    const entry = 3 * Math.max(0, Math.min(lightSteps, Math.round(tone * lightSteps))), hue = hues[Math.round(slope * hueSteps)];
    for (let channel = 0; channel < 3; channel++) light[at + channel] = rising[entry + channel] * (1 - hue) + falling[entry + channel] * hue;
  }

  // Writes the color of a point of the slice. It is placed between the rays by descending
  // the Farey tree, as the sign of the imaginary part of a trace tells the side of its ray.
  // A trace is λ + 1/λ, and λ is real on the ray of its word. Off the ray, the distance to
  // it is about the argument of λ times a scale, |λ / λ′|. The arguments of two neighbors,
  // one positive and one negative, add up to that of their mediant.
  const thinnest = 14 * pixel;
  function paintSky(x, y, rim, light, at) {
    // The neighbors 0/1 and 1/1 and the word across: traces, their derivatives and arguments.
    let lr = y, li = -x, lu = 0, lv = -1, rr = y, ri = -x - 2, ru = 0, rv = -1, ar = 2, ai = 0, au = 0, av = 0;
    let leftTurn = turnOf(lr, li), rightTurn = turnOf(rr, ri);
    // These two rays are always seen. Others are, if there is room between larger ones.
    const first = Math.min(-x, x + 2);
    let line = 1 - first / pixel / 1.2, fold = fading(3 * first);
    // The square of the distance to the nearest place where a λ is ±1, which is a cusp.
    let edge = first * first + (y > 2 ? (y - 2) * (y - 2) : 0);
    let slope = 0, width = 1;
    for (let count = 0; count < 400; count++) {
      const mr = lr * rr - li * ri - ar, mi = lr * ri + li * rr - ai;
      const mu = lu * rr - lv * ri + lr * ru - li * rv - au, mv = lu * ri + lv * rr + lr * rv + li * ru - av;
      const speed = mu * mu + mv * mv, turn = turnOf(mr, mi), scale = Math.sqrt(measures[0] / speed);
      const room = 2 * scale * Math.min(leftTurn, rightTurn);
      // The rays between smaller neighbors are even closer to each other.
      if (room < thinnest) break;
      const away = turn * scale;
      if (away * away < edge) {
        const power = measures[1], least = 1.5 * (power * power - 1) / (power * power + 4 * power + 1) * scale;
        // The logarithm takes time and is never less than this fraction.
        if (away * away + least * least < edge) {
          const growth = 0.5 * Math.log(power) * scale;
          edge = Math.min(edge, away * away + growth * growth);
        }
      }
      if (away < room) {
        const strength = smooth((room - thinnest) / (28 * pixel));
        const below = mr < 2 ? (2 - mr) / Math.sqrt(speed) : 0;
        const distance = below ? Math.sqrt(away * away + below * below) : away;
        line = Math.max(line, strength * (1 - distance / pixel / 1.2));
        // Each ray lights its surroundings, and those of the smaller ones stand out from it.
        fold += strength * (1 - away / room) * (fading(6 * distance / room) - fold);
      }
      width /= 2;
      if (mi > 0) {
        ar = lr;
        ai = li;
        au = lu;
        av = lv;
        lr = mr;
        li = mi;
        lu = mu;
        lv = mv;
        leftTurn = turn;
        slope += width;
      } else {
        ar = rr;
        ai = ri;
        au = ru;
        av = rv;
        rr = mr;
        ri = mi;
        ru = mu;
        rv = mv;
        rightTurn = turn;
      }
      const size = Math.abs(ar) + Math.abs(ai);
      if (size > 1e30) {
        // Traces this large only count by their direction and the ratio to the derivative.
        const factor = 1e10 / size;
        ar *= factor;
        ai *= factor;
        au *= factor;
        av *= factor;
        if (mi > 0) {
          lr *= factor;
          li *= factor;
          lu *= factor;
          lv *= factor;
        } else {
          rr *= factor;
          ri *= factor;
          ru *= factor;
          rv *= factor;
        }
      }
      // A long row of rays on the same side is passed by in one step.
      const ratio = mi > 0 ? leftTurn / rightTurn : rightTurn / leftTurn;
      if (ratio < 10) continue;
      if (ratio > 1e6) break;
      // The row ends near the point after about `ratio` rays. The last fifth is walked, as those
      // rays are close enough to light it.
      const most = Math.floor(0.8 * ratio) - 3;
      const skip = mi > 0
        ? passBy(lr, li, lu, lv, ar, ai, au, av, rr, ri, ru, rv, most)
        : passBy(rr, ri, ru, rv, ar, ai, au, av, lr, li, lu, lv, most);
      if (!skip) continue;
      ar = row[4];
      ai = row[5];
      au = row[6];
      av = row[7];
      if (mi > 0) {
        lr = row[0];
        li = row[1];
        lu = row[2];
        lv = row[3];
        leftTurn = turnOf(lr, li);
        slope += width * (1 - 2 ** -skip);
      } else {
        rr = row[0];
        ri = row[1];
        ru = row[2];
        rv = row[3];
        rightTurn = turnOf(rr, ri);
      }
      width *= 2 ** -skip;
    }
    slope += width * leftTurn / (leftTurn + rightTurn || 1);
    const dusk = fading(Math.sqrt(edge) / 0.16);
    const tone = 0.17 + 0.1 * dusk + (0.2 + 0.15 * dusk) * fold + 0.3 * Math.max(0, line) ** 2 + 0.55 * rim;
    pick(light, at, Math.min(0.97, tone), slope);
  }

  // Writes the color of a point below the slice: that of the largest leaf it lies in. For a
  // trace t, the logarithm of (2 − t) / (2 + t) measures the leaf like squared paper: its real
  // part leads from the cusp downward, and its imaginary part from the rib to the sides.
  const smallest = 3 * pixel;
  // The tone and the slope so far, without allocations as above.
  const ground = new Float64Array(2);
  // Paints the leaf of the word with the trace re + i im, if the point lies in it.
  function paintLeaf(re, im, speed, slope) {
    const norm = re * re + im * im;
    // The product of 2 − t and the conjugate of 2 + t.
    const even = 4 - norm, odd = -4 * im;
    if (even <= 0 || Math.abs(odd) > leafSlope * even) return false;
    const side = Math.atan2(odd, even), across = Math.abs(side) / leafAngle;
    const down = 0.5 * Math.log(((2 - re) ** 2 + im * im) / ((2 + re) ** 2 + im * im));
    // The pixel as a length on the squared paper.
    const fine = 4 * speed / Math.sqrt(even * even + odd * odd) * pixel;
    const strength = smooth((4 / speed - smallest) / (24 * pixel));
    // Light comes from the slice above. The two halves are folded along the rib.
    const lit = 1 / (1 + Math.exp(0.9 * down)), fold = side > 0 ? 1 : 0.62;
    const veins = Math.max(0, 1 - 12 * fine) * Math.cos(12 * (down + 1.4 * across));
    const rib = Math.max(0, 1 - Math.abs(side) / fine / 1.1), rim = Math.max(0, 1 - (leafAngle - Math.abs(side)) / fine / 1.1);
    const tone = 0.09 + (0.3 * fold * (1 - 0.5 * across) + 0.02 * veins + 0.2 * rib + 0.16 * rim) * (0.25 + 0.75 * lit);
    ground[0] += strength * (tone - ground[0]);
    ground[1] = slope;
    return true;
  }

  function paintGround(x, y, light, at) {
    let lr = y, li = -x, lu = 0, lv = -1, rr = y, ri = -x - 2, ru = 0, rv = -1, ar = 2, ai = 0, au = 0, av = 0;
    let slope = 0, width = 1;
    // The leaves of 0/1 and 1/1 stand behind all others.
    ground[0] = 0.05;
    if (x > -1) paintLeaf(lr, li, 1, 0);
    else paintLeaf(rr, ri, 1, 1);
    for (let count = 0; count < 200; count++) {
      const mr = lr * rr - li * ri - ar, mi = lr * ri + li * rr - ai;
      const mu = lu * rr - lv * ri + lr * ru - li * rv - au, mv = lu * ri + lv * rr + lr * rv + li * ru - av;
      width /= 2;
      const speed = Math.sqrt(mu * mu + mv * mv);
      if (4 / speed < smallest || paintLeaf(mr, mi, speed, slope + width)) break;
      if (mi > 0) {
        ar = lr;
        ai = li;
        au = lu;
        av = lv;
        lr = mr;
        li = mi;
        lu = mu;
        lv = mv;
        slope += width;
      } else {
        ar = rr;
        ai = ri;
        au = ru;
        av = rv;
        rr = mr;
        ri = mi;
        ru = mu;
        rv = mv;
      }
    }
    pick(light, at, ground[0], ground[1]);
  }

  return renderPixels(job, (columns, rows, start, end, light) => {
    for (let point = start; point < end; point++) {
      const x = left + columns[point] * step, y = top - rows[point] * step + maskitCenter;
      const distance = locate(columns[point], rows[point]), local = x - 2 * Math.ceil(x / 2);
      if (distance >= 0) paintSky(local, y, Math.max(0, 1 - distance / 1.4 / job.dot), light, 3 * point);
      else paintGround(local, y, light, 3 * point);
    }
  }, isCurrent);
}
