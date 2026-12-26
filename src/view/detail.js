const reach = 0.36; // heights of the screen within which detail counts

// Finds where a small picture has the most detail near its center, given as RGBA bytes.
// Returns the place as [x, y] in heights of the picture, or nothing if it is flat.
export function findDetail(bytes, width, height) {
  const light = new Float32Array(width * height);
  for (let index = 0; index < light.length; index++) {
    light[index] = 0.3 * bytes[4 * index] + 0.59 * bytes[4 * index + 1] + 0.11 * bytes[4 * index + 2];
  }
  // How much each pixel differs from its neighbors, summed over squares about a tenth as
  // high as the picture by means of a table of running sums.
  const sums = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    for (let x = 0, row = 0; x < width; x++) {
      const here = light[y * width + x];
      if (x) row += Math.min(40, Math.abs(here - light[y * width + x - 1]));
      if (y) row += Math.min(40, Math.abs(here - light[(y - 1) * width + x]));
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row;
    }
  }
  const side = Math.max(1, Math.round(height / 20));
  let best = 0, place;
  for (let y = side; y < height - side; y++) {
    for (let x = side; x < width - side; x++) {
      const top = (y - side) * (width + 1), bottom = (y + side + 1) * (width + 1);
      const activity = sums[bottom + x + side + 1] - sums[bottom + x - side] - sums[top + x + side + 1] + sums[top + x - side];
      const right = (x + 0.5 - width / 2) / height, up = (height / 2 - y - 0.5) / height;
      const weight = activity * Math.exp(-(right * right + up * up) / (reach * reach));
      if (weight > best) [best, place] = [weight, [right, up]];
    }
  }
  return best > 3 * (2 * side + 1) ** 2 ? place : undefined;
}
