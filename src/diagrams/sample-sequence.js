// Pairs of numbers in [0, 1) that cover the unit square more evenly than random ones: the
// first two dimensions of the Sobol sequence, with an Owen scrambling and an order of their
// own for every set. Any 2^k first points of a set lie in different cells of each division
// of the square into 2^k equal boxes, and different sets are unrelated.
// (Burley, "Practical Hash-based Owen Scrambling", JCGT 2020)

function reversed(bits) {
  bits = bits << 16 | bits >>> 16;
  bits = (bits & 0x00ff00ff) << 8 | (bits & 0xff00ff00) >>> 8;
  bits = (bits & 0x0f0f0f0f) << 4 | (bits & 0xf0f0f0f0) >>> 4;
  bits = (bits & 0x33333333) << 2 | (bits & 0xcccccccc) >>> 2;
  return ((bits & 0x55555555) << 1 | (bits & 0xaaaaaaaa) >>> 1) >>> 0;
}

// Flips every bit depending on the bits above it only, so that whole boxes swap places.
function scrambled(bits, seed) {
  let value = reversed(bits) + seed | 0;
  for (const factor of [0x6c50b47c, 0xb82f1e52, 0xc7afe638, 0x8d22f6e6]) value ^= Math.imul(value, factor);
  return reversed(value);
}

function seedOf(set, dimension) {
  let value = Math.imul(set * 3 + dimension + 1, 0x9e3779b1);
  value = Math.imul(value ^ value >>> 16, 0x85ebca6b);
  return value ^ value >>> 13;
}

function secondSobol(index) {
  let bits = 0;
  for (let rest = index, direction = 1 << 31; rest; rest >>>= 1, direction ^= direction >>> 1) {
    if (rest & 1) bits ^= direction;
  }
  return bits >>> 0;
}

export function samplePair(index, set) {
  const place = scrambled(index, seedOf(set, 0));
  return [scrambled(reversed(place), seedOf(set, 1)), scrambled(secondSobol(place), seedOf(set, 2))].map((bits) => bits / 2 ** 32);
}
