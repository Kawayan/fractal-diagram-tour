// A pattern view stores its center in fixed point relative to the current power of two.
// The renderers receive only offsets modulo each layer's tile width.
export const patternUnit = 2n ** 44n;
export const patternOctaves = 11;

export function toPatternFixed(value) {
  return BigInt(Math.round(value * Number(patternUnit)));
}

export function initialPatternView() {
  return { x: toPatternFixed(0.17), y: toPatternFixed(-0.11), level: 0n, phase: 0 };
}

const offset = (coordinate, period) => Number((coordinate % period + period) % period) / Number(period);

// Writes the offset of each octave's tile into offsets and returns it.
export function patternOffsets({ x, y }, offsets = Array.from({ length: patternOctaves }, () => ({ x: 0, y: 0 }))) {
  for (let index = 0; index < offsets.length; index++) {
    const period = patternUnit << BigInt(5 - index);
    offsets[index].x = offset(x, period);
    offsets[index].y = offset(y, period);
  }
  return offsets;
}
