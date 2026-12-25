// Orbits of the logistic map x → r x (1 − x) whose factor r takes the values A and B in the
// order of `letters` (0 for A, 1 for B). One pass through the letters is a round.
//
// The orbits are kept as u = 1 − 2x, for which the map is u → 1 − r/2 + r/2 u². It takes
// fewer steps to compute and stretches by r u, so the critical point is u = 0. Factors that
// throw an orbit out of 0 ≤ x ≤ 1 let u grow without limit.

// Moves the orbits of the points in `list` on by some rounds, four at a time so that the
// processor works on several of them at once.
export function advance(letters, { a, b, u }, list, count, rounds) {
  const { length } = letters;
  let index = 0;
  for (; index + 3 < count; index += 4) {
    const i = list[index], j = list[index + 1], k = list[index + 2], l = list[index + 3];
    const ai = a[i] / 2, aj = a[j] / 2, ak = a[k] / 2, al = a[l] / 2, bi = b[i] / 2, bj = b[j] / 2, bk = b[k] / 2, bl = b[l] / 2;
    const pi = 1 - ai, pj = 1 - aj, pk = 1 - ak, pl = 1 - al, qi = 1 - bi, qj = 1 - bj, qk = 1 - bk, ql = 1 - bl;
    let ui = u[i], uj = u[j], uk = u[k], ul = u[l];
    for (let round = 0; round < rounds; round++) {
      for (let step = 0; step < length; step++) {
        if (letters[step]) {
          ui = qi + bi * ui * ui;
          uj = qj + bj * uj * uj;
          uk = qk + bk * uk * uk;
          ul = ql + bl * ul * ul;
        } else {
          ui = pi + ai * ui * ui;
          uj = pj + aj * uj * uj;
          uk = pk + ak * uk * uk;
          ul = pl + al * ul * ul;
        }
      }
    }
    u[i] = ui;
    u[j] = uj;
    u[k] = uk;
    u[l] = ul;
  }
  for (; index < count; index++) {
    const i = list[index], ai = a[i] / 2, bi = b[i] / 2;
    let ui = u[i];
    for (let round = 0; round < rounds; round++) {
      for (let step = 0; step < length; step++) {
        const half = letters[step] ? bi : ai;
        ui = 1 - half + half * ui * ui;
      }
    }
    u[i] = ui;
  }
}

// The same for about `steps` steps, and writes the Lyapunov exponents over them to `exponent`.
export function measure(letters, { a, b, u }, exponent, list, count, steps) {
  const { length } = letters;
  const group = Math.max(1, Math.floor(96 / length)); // rounds between two logarithms, which cost much
  const groups = Math.ceil(steps / (group * length));
  let shareOfB = 0;
  for (const letter of letters) shareOfB += letter / length;
  let index = 0;
  for (; index + 3 < count; index += 4) {
    const i = list[index], j = list[index + 1], k = list[index + 2], l = list[index + 3];
    const ai = a[i] / 2, aj = a[j] / 2, ak = a[k] / 2, al = a[l] / 2, bi = b[i] / 2, bj = b[j] / 2, bk = b[k] / 2, bl = b[l] / 2;
    const pi = 1 - ai, pj = 1 - aj, pk = 1 - ak, pl = 1 - al, qi = 1 - bi, qj = 1 - bj, qk = 1 - bk, ql = 1 - bl;
    let ui = u[i], uj = u[j], uk = u[k], ul = u[l];
    let si = 0, sj = 0, sk = 0, sl = 0;
    for (let part = 0; part < groups; part++) {
      let mi = 1, mj = 1, mk = 1, ml = 1;
      for (let round = 0; round < group; round++) {
        for (let step = 0; step < length; step++) {
          mi *= ui;
          mj *= uj;
          mk *= uk;
          ml *= ul;
          if (letters[step]) {
            ui = qi + bi * ui * ui;
            uj = qj + bj * uj * uj;
            uk = qk + bk * uk * uk;
            ul = ql + bl * ul * ul;
          } else {
            ui = pi + ai * ui * ui;
            uj = pj + aj * uj * uj;
            uk = pk + ak * uk * uk;
            ul = pl + al * ul * ul;
          }
        }
      }
      si += Math.log(Math.abs(mi) + 1e-300);
      sj += Math.log(Math.abs(mj) + 1e-300);
      sk += Math.log(Math.abs(mk) + 1e-300);
      sl += Math.log(Math.abs(ml) + 1e-300);
    }
    u[i] = ui;
    u[j] = uj;
    u[k] = uk;
    u[l] = ul;
    exponent[i] = si;
    exponent[j] = sj;
    exponent[k] = sk;
    exponent[l] = sl;
  }
  for (; index < count; index++) {
    const i = list[index], ai = a[i] / 2, bi = b[i] / 2;
    let ui = u[i], sum = 0;
    for (let part = 0; part < groups; part++) {
      let product = 1;
      for (let round = 0; round < group; round++) {
        for (let step = 0; step < length; step++) {
          const half = letters[step] ? bi : ai;
          product *= ui;
          ui = 1 - half + half * ui * ui;
        }
      }
      sum += Math.log(Math.abs(product) + 1e-300);
    }
    u[i] = ui;
    exponent[i] = sum;
  }
  for (index = 0; index < count; index++) {
    const i = list[index];
    exponent[i] = exponent[i] / (groups * group * length)
      + (1 - shareOfB) * Math.log(Math.abs(a[i]) + 1e-300) + shareOfB * Math.log(Math.abs(b[i]) + 1e-300);
  }
}

// Looks for the stable cycle that the orbit from u is about to reach. Newton's method takes
// it there at once, however slowly the orbit itself would settle. `near` is how close the orbit
// has to come back before a cycle is tried. Writes to `cycle` the length in rounds, the
// multiplier (the stretching over one turn, between −1 and 1) and its derivatives by A and B.
export function findCycle(letters, a, b, start, longest, cycle, near = 1e-3) {
  const { length } = letters, halfA = a / 2, halfB = b / 2;
  let u = start;
  for (let period = 1; period <= longest; period++) {
    for (let step = 0; step < length; step++) {
      const half = letters[step] ? halfB : halfA;
      u = 1 - half + half * u * u;
    }
    if (Math.abs(u - start) < near && refineCycle(letters, a, b, start, period, cycle)) return true;
  }
  return false;
}

function refineCycle(letters, a, b, start, period, cycle) {
  const { length } = letters;
  let multiplier, slopeA, slopeB;
  for (let attempt = 0; ; attempt++) {
    // slopeA and slopeB are the derivatives of u by A and B for a fixed start.
    let u = start;
    multiplier = 1;
    slopeA = 0;
    slopeB = 0;
    for (let round = 0; round < period; round++) {
      for (let step = 0; step < length; step++) {
        const isB = letters[step], r = isB ? b : a, stretch = r * u, gain = (u * u - 1) / 2;
        slopeA = stretch * slopeA + (isB ? 0 : gain);
        slopeB = stretch * slopeB + (isB ? gain : 0);
        multiplier *= stretch;
        u = 1 + r * gain;
      }
    }
    const distance = (u - start) / (1 - multiplier);
    if (Math.abs(distance) < 1e-11) break;
    // Chance returns of a chaotic orbit show at once by their strong stretching.
    if (attempt === 6 || !(Math.abs(distance) < 0.1) || Math.abs(multiplier) > 8) return false;
    start += distance;
  }
  if (Math.abs(multiplier) >= 1) return false;

  // The start of the closed orbit moves with A and B too.
  slopeA /= 1 - multiplier;
  slopeB /= 1 - multiplier;
  let u = start, product = 1, gradientA = 0, gradientB = 0, rounds = 0;
  do {
    for (let step = 0; step < length; step++) {
      const isB = letters[step], r = isB ? b : a, stretch = r * u, gain = (u * u - 1) / 2;
      gradientA = gradientA * stretch + product * (r * slopeA + (isB ? 0 : u));
      gradientB = gradientB * stretch + product * (r * slopeB + (isB ? u : 0));
      product *= stretch;
      slopeA = stretch * slopeA + (isB ? 0 : gain);
      slopeB = stretch * slopeB + (isB ? gain : 0);
      u = 1 + r * gain;
    }
    rounds++;
    // An orbit that settles slowly may have come close only after several turns.
  } while (rounds < period && Math.abs(u - start) > 1e-9);
  cycle.period = rounds;
  cycle.multiplier = product;
  cycle.gradientA = gradientA;
  cycle.gradientB = gradientB;
  return true;
}
