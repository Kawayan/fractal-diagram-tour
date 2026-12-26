// The factor of three represents Koch and carpet landmarks exactly.
export const viewUnit = 3n << 48n;

export function toViewFixed(value) {
  return BigInt(Math.round(value * Number(viewUnit)));
}

export function fromViewFixed(value) {
  return Number(value) / Number(viewUnit);
}

// The exact fixed-point value of a decimal number given as text, at a zoom level. Places
// deeper than about 2^50 have more digits than a number can hold.
export function toViewFixedText(text, level = 0n) {
  const parts = /^([-−]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!parts) throw new Error(`Not a decimal number: ${text}`);
  const [, sign, whole, digits = ''] = parts;
  const scaled = BigInt(whole + digits) * viewUnit, divisor = 10n ** BigInt(digits.length);
  const [dividend, unit] = level >= 0n ? [scaled << level, divisor] : [scaled, divisor << -level];
  const value = (2n * dividend + unit) / (2n * unit); // rounded
  return sign ? -value : value;
}
