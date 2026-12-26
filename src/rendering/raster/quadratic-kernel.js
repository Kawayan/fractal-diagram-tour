// Passes pictures and points to the WebAssembly kernel (native/mandelbrot.rs), which follows
// many points at once: the points of a tile of the picture take their steps together until
// they part, and then go on several at a time.

// The orbits and tables in the memory of a kernel, so that only new ones are written.
const loaded = new WeakMap();

const orbitSize = 10; // The settings of one orbit.

// The squared radius of a circle that every orbit leaves for good. Bounded orbits of z² + c
// stay within R = (1 + √(1 + 4|c|)) / 2, or 2 where c varies.
function boundedSize(julia, cx, cy) {
  const radius = julia ? (1 + Math.sqrt(1 + 4 * Math.hypot(cx, cy))) / 2 : 2;
  return Math.max(4, 1.5 * radius) ** 2;
}

function skipCount(length) {
  let count = 0;
  for (let steps = length - 2 >> 3; steps > 0; steps >>= 1) count += steps;
  return count;
}

// Writes the orbits behind the memory that the kernel uses itself, and returns their settings.
function loadOrbits(kernel, orbits, largestC) {
  const known = loaded.get(kernel);
  const key = orbits.flatMap((orbit) => [orbit, orbit.length]);
  const same = known && known.key.length === key.length && known.key.every((value, index) => value === key[index]);
  if (same) {
    const steady = known.largestC === largestC;
    known.largestC = largestC;
    for (const settings of known.settings) settings[orbitSize - 1] = steady ? 0 : 1;
    return known.settings;
  }
  let at = Math.ceil(kernel.free_memory() / 16) * 16;
  const take = (bytes) => {
    const from = at;
    at += Math.ceil(bytes / 16) * 16;
    return from;
  };
  const settings = orbits.map(({ length, escaped, records, small }) => [
    take(8 * length), take(8 * length), length, escaped ? 1 : 0,
    take(8 * records.length), records.length, take(32 * small.size), small.size,
    take(56 * skipCount(length)), 1,
  ]);
  const missing = at - kernel.memory.buffer.byteLength;
  if (missing > 0) kernel.memory.grow(Math.ceil(missing / 65536));
  const memory = kernel.memory.buffer;
  orbits.forEach(({ re, im, length, records, small }, index) => {
    const [reAt, imAt, , , recordsAt, , smallAt] = settings[index];
    new Float64Array(memory, reAt, length).set(re.subarray(0, length));
    new Float64Array(memory, imAt, length).set(im.subarray(0, length));
    new Float64Array(memory, recordsAt, records.length).set(records);
    new Float64Array(memory, smallAt, 4 * small.size).set([...small].flatMap(([place, point]) => [place, ...point]));
  });
  loaded.set(kernel, { key, settings, largestC });
  return settings;
}

// Makes the kernel follow the points of a picture. plane: { julia, level, step, left, top },
// as for createDeepFollower() or, without orbits, for createShallowFollower().
//
// Returns follow(columns, rows, start, end, fates, values), which writes how the orbits of the
// points from start to end end, and four values for each, from index 0 on:
//   escaped  the smooth number of steps, its gradient per pixel [right, up]
//   inside   the multiplier of the cycle that attracts the point, and its change per pixel
export function createKernelFollower(kernel, { julia, cx = 0, cy = 0, level = 0, left, top, step }, limit, rules) {
  const { orbits, largestC = 0, roughest, trap } = rules;
  const deep = Boolean(orbits);
  const settings = [
    julia ? 1 : 0, deep ? 1 : 0, deep ? -level : 0, step, left, top, cx, cy, limit, boundedSize(julia, cx, cy), roughest,
    trap ? 1 : 0, trap?.x ?? 0, trap?.y ?? 0, trap?.radius ?? 0, largestC,
    ...(deep ? loadOrbits(kernel, orbits, largestC).flat() : new Array(2 * orbitSize).fill(0)),
    trap?.period ?? 0,
  ];
  new Float64Array(kernel.memory.buffer, kernel.settings(), 48).set(settings);
  kernel.begin();
  const batch = kernel.capacity();
  return (columns, rows, start, end, fates, values) => {
    for (let from = start; from < end; from += batch) {
      const count = Math.min(batch, end - from), at = from - start;
      const memory = kernel.memory.buffer;
      new Float64Array(memory, kernel.columns(), count).set(columns.subarray(from, from + count));
      new Float64Array(memory, kernel.rows(), count).set(rows.subarray(from, from + count));
      kernel.follow(count);
      fates.set(new Uint8Array(memory, kernel.fates(), count), at);
      values.set(new Float64Array(memory, kernel.values(), 4 * count), 4 * at);
    }
  };
}
