import { shadesOf } from './shades.js';

// Paints disks like drops of enamel: shaded as a sphere lit from the upper left, with a
// thin bright rim. Disks of any size are allowed, from a pixel to far beyond the canvas.
const tones = 40, tints = 8;
// Where the light is reflected, in radii from the center, and the change in lightness from
// there to the rim.
const highlight = [-0.36, -0.42];
const glazeStops = [[0, 0.25], [0.1, 0.19], [0.36, 0.06], [0.72, -0.02], [1, -0.1]];
const serif = '"Shippori Mincho", "Yu Mincho", "Hiragino Mincho ProN", serif';

export function createEnamel({ context, dot, palette, width, height }) {
  const shades = shadesOf(palette);
  const span = Math.hypot(width, height);
  const flats = new Map(), glazes = new Map();
  const rims = Array.from({ length: 5 }, () => new Path2D());
  const labels = [];
  let glow;
  const unitDisk = new Path2D();
  unitDisk.arc(0, 0, 1, 0, 2 * Math.PI);

  // The shading of a disk of radius 1.
  function glaze(bin) {
    let gradient = glazes.get(bin);
    if (gradient) return gradient;
    const tone = Math.floor(bin / (tints + 1)) / tones, tint = bin % (tints + 1) / tints;
    gradient = context.createRadialGradient(...highlight, 0, 0, 0, 1);
    for (const [at, change] of glazeStops) gradient.addColorStop(at, shades.blend(tone + change, tint));
    glazes.set(bin, gradient);
    return gradient;
  }

  // Where a point lies between the highlight at 0 and the rim at 1, for a disk of radius 1.
  function depthAt(x, y) {
    const dx = x - highlight[0], dy = y - highlight[1], square = dx * dx + dy * dy;
    const along = highlight[0] * dx + highlight[1] * dy;
    return square / (Math.sqrt(along * along + square * (1 - highlight[0] ** 2 - highlight[1] ** 2)) - along || 1);
  }

  function toneAt(depth) {
    const next = Math.max(1, glazeStops.findIndex(([at]) => at >= depth));
    const [from, low] = glazeStops[next - 1], [to, high] = glazeStops[next];
    return low + (high - low) * Math.min(1, (depth - from) / (to - from));
  }

  // The outline of a disk whose edge is almost straight on the canvas, given by the
  // direction (nx, ny) to its center and the distance to its edge.
  function largeDisk(nx, ny, distance, curvature) {
    const path = new Path2D(), reach = span + Math.abs(distance);
    const edge = distance + curvature * distance * distance / 2, bulge = curvature * reach * reach / 2;
    const point = (along, depth) => [width / 2 + nx * depth - ny * along, height / 2 + ny * depth + nx * along];
    path.moveTo(...point(-reach, edge + bulge));
    path.quadraticCurveTo(...point(0, edge - bulge), ...point(reach, edge + bulge));
    path.lineTo(...point(reach, reach * 2));
    path.lineTo(...point(-reach, reach * 2));
    path.closePath();
    return path;
  }

  return {
    // The disk that all others lie in, with a halo around it. It is lighter in the middle.
    // It is given like the disks below.
    ground(bx, by, radius, tone, middle, distance) {
      const x = width / 2 + bx * radius, y = height / 2 - by * radius;
      const lightAt = (away) => shades.rising(tone + (middle - tone) * Math.max(0, 1 - away) ** 1.5);
      const haloAt = (away) => shades.rising(0.55, 0.3 * (1 - away) ** 2.4);
      const outline = new Path2D(), stops = [0, 1, 2, 3, 4, 5, 6];
      if (radius <= 2e4) {
        const halo = context.createRadialGradient(x, y, radius, x, y, radius + 0.42 * Math.min(radius, height));
        for (const step of stops) halo.addColorStop(step / 6, haloAt(step / 6));
        context.fillStyle = halo;
        context.fillRect(0, 0, width, height);
        const light = context.createRadialGradient(x, y, 0, x, y, radius);
        for (const step of stops) light.addColorStop(step / 6, lightAt(step / 6));
        context.fillStyle = light;
        outline.arc(x, y, radius, 0, 2 * Math.PI);
      } else {
        // The light hardly changes within the canvas, and the edge is almost straight.
        const length = Math.hypot(bx, by), nx = bx / length, ny = -by / length;
        const px = width / 2 + nx * distance, py = height / 2 + ny * distance;
        if (distance > -span) {
          const halo = context.createLinearGradient(px, py, px - nx * 0.42 * height, py - ny * 0.42 * height);
          for (const step of stops) halo.addColorStop(step / 6, haloAt(step / 6));
          context.fillStyle = halo;
          context.fillRect(0, 0, width, height);
          outline.addPath(largeDisk(nx, ny, distance, 1 / radius));
        } else outline.rect(-9, -9, width + 18, height + 18);
        context.fillStyle = lightAt(length);
      }
      context.fill(outline);
      context.lineWidth = 1.2 * dot;
      context.strokeStyle = shades.rising(0.97, 0.8);
      context.stroke(outline);
    },
    // A point of light.
    spark(bx, by, radius, size) {
      context.setTransform(size, 0, 0, size, width / 2 + bx * radius, height / 2 - by * radius);
      if (!glow) {
        glow = context.createRadialGradient(0, 0, 0, 0, 0, 1);
        for (let step = 0; step <= 5; step++) glow.addColorStop(step / 5, shades.rising(0.95, 0.7 * (1 - step / 5) ** 2.2));
      }
      context.fillStyle = glow;
      context.fill(unitDisk);
      context.setTransform(1, 0, 0, 1, 0, 0);
    },
    // A disk with this radius in pixels, whose center is (bx, by) radii to the right of and
    // above the middle of the canvas. For a radius beyond 2e4, distance is that from the
    // middle of the canvas to the edge in pixels, positive outside the disk.
    disk(bx, by, radius, tone, tint, distance) {
      const bin = Math.round(tones * Math.max(0, Math.min(1, tone))) * (tints + 1) + Math.round(tints * tint);
      const x = width / 2 + bx * radius, y = height / 2 - by * radius;
      if (radius < 5 * dot) {
        let path = flats.get(bin);
        if (!path) flats.set(bin, path = new Path2D());
        path.moveTo(x + radius, y);
        path.arc(x, y, radius, 0, 2 * Math.PI);
        return;
      }
      if (radius <= 40 * dot) {
        context.setTransform(radius, 0, 0, radius, x, y);
        context.fillStyle = glaze(bin);
        context.fill(unitDisk);
        context.setTransform(1, 0, 0, 1, 0, 0);
      }
      const length = Math.hypot(bx, by), nx = bx / length, ny = -by / length;
      let outline = new Path2D();
      if (radius <= 2e4) outline.arc(x, y, radius, 0, 2 * Math.PI);
      else if (distance < -span) outline = null;
      else outline = largeDisk(nx, ny, distance / length, 1 / radius);
      if (radius > 40 * dot) {
        if (radius < 1e6) {
          const gradient = context.createRadialGradient(x + highlight[0] * radius, y + highlight[1] * radius, 0, x, y, radius);
          for (const [at, change] of glazeStops) gradient.addColorStop(at, shades.blend(tone + change, tint));
          context.fillStyle = gradient;
        } else context.fillStyle = shades.blend(tone + toneAt(depthAt(-bx, by)), tint);
        if (outline) context.fill(outline);
        else context.fillRect(0, 0, width, height);
      }
      if (!outline) return;
      // Light caught under the glaze along the edge.
      if (radius > 24 * dot) {
        const depth = Math.min(0.3 * radius, 80 * dot);
        let edge;
        if (radius < 1e6) edge = context.createRadialGradient(x, y, radius - depth, x, y, radius);
        else {
          const px = width / 2 + nx * distance, py = height / 2 + ny * distance;
          edge = context.createLinearGradient(px + nx * depth, py + ny * depth, px, py);
        }
        for (let step = 0; step <= 4; step++) edge.addColorStop(step / 4, shades.blend(0.8, tint, 0.26 * (step / 4) ** 2));
        context.fillStyle = edge;
        context.fill(outline);
      }
      rims[Math.min(4, Math.floor(Math.log2(radius / dot / 4)))].addPath(outline);
    },
    // A number in a disk, if it is large enough to read.
    label(x, y, text, radius, tone) {
      const size = Math.min(26 * dot, radius * 0.95 / Math.max(1.6, text.length * 0.62));
      if (size >= 10 * dot) labels.push([x, y, text, size, tone]);
    },
    // A fraction, set one number above the other.
    fraction(x, y, p, q, radius, tone) {
      const digits = Math.max(String(Math.abs(p)).length, String(q).length);
      const size = Math.min(23 * dot, radius * 0.85 / Math.max(1.6, digits * 0.62));
      if (size < 10 * dot) return;
      const rule = 0.3 * size * (digits + 0.7);
      labels.push([x, y - 0.62 * size, String(Math.abs(p)), size, tone], [x, y + 0.62 * size, String(q), size, tone, rule]);
      if (p < 0) labels.push([x - rule - 0.5 * size, y, '−', size, tone]);
    },
    disks() {
      for (const [bin, path] of flats) {
        context.fillStyle = shades.blend(Math.floor(bin / (tints + 1)) / tones, bin % (tints + 1) / tints);
        context.fill(path);
      }
      context.lineWidth = dot;
      for (const [index, path] of rims.entries()) {
        context.strokeStyle = shades.rising(0.97, 0.25 + 0.12 * index);
        context.stroke(path);
      }
    },
    text() {
      context.save();
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      for (const [x, y, text, size, tone, bar] of labels) {
        context.font = `${size}px ${serif}`;
        context.fillStyle = tone > 0.62 ? shades.ink(0.75) : shades.rising(0.97, 0.8);
        context.fillText(text, x, y + 0.04 * size);
        if (bar) context.fillRect(x - bar, y - 0.62 * size - 0.4 * dot, 2 * bar, 0.8 * dot);
      }
      context.restore();
    },
  };
}
