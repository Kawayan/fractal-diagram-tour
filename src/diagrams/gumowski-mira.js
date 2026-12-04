export const gumowskiMiraParameters = [-0.4, -0.48, -0.18];
export const gumowskiMiraBurnIn = 1024;

function mapCoordinate(x, mu) {
  const square = x * x;
  return mu * x + 2 * (1 - mu) * square / (1 + square);
}

export function gumowskiMiraStep(x, y, mu) {
  const nextX = y + 0.008 * (1 - 0.05 * y * y) * y + mapCoordinate(x, mu);
  const nextY = -x + mapCoordinate(nextX, mu);
  return [nextX, nextY];
}

export function createGumowskiMiraOrbit(mu) {
  let x = 0.1, y = 0;
  return () => {
    [x, y] = gumowskiMiraStep(x, y, mu);
    return [x * 0.1, y * 0.1, Math.max(0, Math.min(1, 0.5 + y / 30))];
  };
}
