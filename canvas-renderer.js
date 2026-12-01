const palettes = [
  [[0.065, 0.045, 0.18], [0.39, 0.20, 0.93], [0.97, 0.30, 0.66], [0.30, 0.93, 0.94]],
  [[0.15, 0.045, 0.14], [0.65, 0.17, 0.52], [1.00, 0.31, 0.30], [1.00, 0.79, 0.37]],
  [[0.025, 0.085, 0.20], [0.17, 0.34, 0.94], [0.12, 0.82, 0.77], [0.76, 1.00, 0.60]],
];
const highlight = [0.92, 0.95, 1.0];
const tileSamples = 256;
const octaveCount = 11;

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

const mix = (a, b, t) => a + (b - a) * t;

// Keep the tile formulas in sync with the shader in explorer.js.
const motifs = [
  (u, v) => {
    const sum = u + v;
    const difference = Math.abs(u - v);
    const petal = Math.abs(sum - 0.36) + 0.65 * difference;
    const petalLight = Math.exp(-25 * Math.abs(petal - 0.138));
    const ring = Math.exp(-38 * Math.abs(Math.sqrt(u * u + v * v) - 0.285));
    const veins = 0.5 + 0.5 * Math.cos(30 * (sum - 0.5 * difference));
    return [0.66 * petalLight + 0.23 * ring + 0.11 * veins, smoothstep(0.31, 0.78, sum)];
  },
  (u, v) => {
    const radius = Math.hypot(u, v);
    const angle = Math.atan2(v, Math.max(u, 0.00001));
    const star = 0.235 + 0.105 * Math.cos(8 * angle);
    const petals = Math.exp(-37 * Math.abs(radius - star));
    const rim = Math.exp(-54 * Math.abs(radius - 0.39));
    const core = Math.exp(-180 * radius * radius);
    return [0.68 * petals + 0.22 * rim + 0.38 * core, smoothstep(0.07, 0.45, radius)];
  },
  (u, v) => {
    const square = Math.max(u, v);
    const inner = Math.min(u, v);
    const corridors = Math.exp(-60 * Math.min(Math.abs(square - 0.16), Math.abs(square - 0.36)));
    const diagonal = Math.exp(-48 * Math.abs(u - v)) * smoothstep(0.16, 0.41, square);
    const cross = Math.exp(-52 * inner) * (1 - smoothstep(0.14, 0.31, square));
    return [0.72 * corridors + 0.39 * diagonal + 0.34 * cross, smoothstep(0.03, 0.49, square)];
  },
  (u, v) => {
    const radius = Math.hypot(u, v);
    const other = Math.hypot(0.5 - u, 0.5 - v);
    const wave = 0.5 + 0.25 * (Math.cos(32 * radius) + Math.cos(32 * other));
    const interference = 0.5 + 0.5 * Math.cos(20 * (radius - other));
    return [0.10 + 0.80 * wave * wave, interference];
  },
];

function sampleMotif(motif) {
  const light = new Float32Array(tileSamples ** 2);
  const color = new Float32Array(light.length);
  for (let y = 0; y < tileSamples; y++) {
    for (let x = 0; x < tileSamples; x++) {
      const u = x / (2 * (tileSamples - 1));
      const v = y / (2 * (tileSamples - 1));
      const [intensity, hue] = motif(u, v);
      const index = y * tileSamples + x;
      light[index] = intensity ** 1.35;
      color[index] = hue;
    }
  }
  return { light, color };
}

function sampleAxis(samples, offset, frequency, inverted) {
  for (let pixel = 0; pixel < samples.length; pixel++) {
    const screen = (pixel + 0.5) / samples.length - 0.5;
    const point = offset + (inverted ? -screen : screen) * frequency;
    samples[pixel] = Math.round(Math.abs(point - Math.round(point)) * 2 * (tileSamples - 1));
  }
}

export function createCanvasRenderer(canvas) {
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Canvas 2D unavailable');
  const sampled = new Map();
  let image;
  let layers;
  let vignette;

  return {
    resize(width, height) {
      const ratio = Math.min(1, Math.sqrt(72000 / (width * height)));
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      image = context.createImageData(canvas.width, canvas.height);
      layers = Array.from({ length: octaveCount }, () => ({
        columns: new Uint16Array(image.width),
        rows: new Uint16Array(image.height),
        weight: 0,
      }));
      vignette = new Float32Array(image.width * image.height);
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const radius = Math.hypot((x + 0.5) / image.width - 0.5, (y + 0.5) / image.height - 0.5);
          vignette[y * image.width + x] = 1.02 - 0.32 * smoothstep(0.16, 0.70, radius);
        }
      }
    },
    draw(aspect, phase, offsets, palette, pattern = 0) {
      if (!sampled.has(pattern)) sampled.set(pattern, sampleMotif(motifs[pattern]));
      const motif = sampled.get(pattern);
      let total = 0;
      const active = [];
      for (let index = 0; index < layers.length; index++) {
        const octave = index - 5;
        const weight = 1 - smoothstep(0, 4, Math.abs(octave - phase));
        if (weight === 0) continue;
        const layer = layers[index];
        const frequency = 2 ** (octave - phase);
        layer.weight = weight;
        sampleAxis(layer.columns, offsets[index].x, frequency * aspect, false);
        sampleAxis(layer.rows, offsets[index].y, frequency, true);
        total += weight;
        active.push(layer);
      }

      const [dark, a, b, c] = palettes[palette];
      let pixel = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++, pixel++) {
          let light = 0;
          let color = 0;
          for (const layer of active) {
            const tile = layer.rows[y] * tileSamples + layer.columns[x];
            light += motif.light[tile] * layer.weight;
            color += motif.color[tile] * layer.weight;
          }
          light /= total;
          const hue = 0.5 + 0.5 * Math.sin(20 * color / total + 8 * light);
          const mid = smoothstep(0.12, 0.55, hue);
          const bright = smoothstep(0.53, 0.9, hue);
          const shade = smoothstep(0.04, 0.69, 1.45 * light + 0.05);
          const glow = 0.55 * smoothstep(0.22, 0.53, light);
          for (let channel = 0; channel < 3; channel++) {
            const base = mix(mix(a[channel], b[channel], mid), c[channel], bright);
            image.data[pixel * 4 + channel] = mix(mix(dark[channel], base, shade), highlight[channel], glow) * vignette[pixel] * 255;
          }
          image.data[pixel * 4 + 3] = 255;
        }
      }
      context.putImageData(image, 0, 0);
    },
  };
}
