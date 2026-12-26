// How long the exhibits take, learned while they are drawn, in ms per pixel of one worker.
const costs = new Map();
const usual = 1.2e-3;

// `pass` is that of the jobs in render-raster.js. The first passes cost about the same.
export function costOf(name, pass) {
  const known = (each) => costs.get(`${name} ${each}`);
  if (pass === 2) return known(2) ?? 3 * costOf(name, 1);
  return known(pass) ?? known(1 - pass) ?? usual;
}

export const isKnown = (name, pass) => costs.has(`${name} ${pass}`);

export function learnCost(name, pass, pixels, ms) {
  const key = `${name} ${pass}`, last = costs.get(key), cost = Math.max(0.01, ms) / pixels;
  // Small pieces say little about the rest of the picture.
  const weight = Math.min(0.6, pixels / 200000 + 0.05);
  costs.set(key, last === undefined ? cost : last + weight * (cost - last));
}
