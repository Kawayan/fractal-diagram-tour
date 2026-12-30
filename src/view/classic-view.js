// The factor of three represents Koch and carpet landmarks exactly.
export const viewUnit = 3n << 48n;

export function toViewFixed(value) {
  return BigInt(Math.round(value * Number(viewUnit)));
}

export function fromViewFixed(value) {
  return Number(value) / Number(viewUnit);
}

// Scale before converting a deep coordinate to a double. Keep the leading bits
// even for points very close to zero, and shift the magnitude so both signs round alike.
export function fromViewFixedAt(value, level) {
  if (level <= 900n) return fromViewFixed(value) * 2 ** -Number(level);
  const magnitude = value < 0n ? -value : value;
  const drop = BigInt(Math.max(0, magnitude.toString(16).length * 4 - 64));
  const leading = Number(magnitude >> drop) / Number(viewUnit);
  const exponent = Number(drop - level);
  // Split the power for subnormal results whose exponent alone would underflow.
  const scaled = leading * 2 ** Math.max(-1000, exponent) * 2 ** Math.min(0, exponent + 1000);
  return value < 0n ? -scaled : scaled;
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
