// The factor of three represents Koch and carpet landmarks exactly.
export const viewUnit = 3n << 48n;

export function toViewFixed(value) {
  return BigInt(Math.round(value * Number(viewUnit)));
}

export function fromViewFixed(value) {
  return Number(value) / Number(viewUnit);
}
