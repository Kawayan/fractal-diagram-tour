import { decodeTable, lightRamp, rampSize, rgb } from '../rendering/color-ramp.js';

// The studio in which the solids are lit, in linear light, with colors from the palette.

const linear = (color) => [...rgb(Number.parseInt(color.slice(1), 16))].map((channel) => decodeTable[channel]);
const scaled = (color, factor) => color.map((channel) => channel * factor);
const mixed = (a, b, amount) => a.map((channel, index) => channel + (b[index] - channel) * amount);
const luminance = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
// The hue of a color at a luminance of 1, made paler by `white`.
const lightOf = (color, white) => mixed(scaled(color, 1 / Math.max(0.02, luminance(color))), [1, 1, 1], white);

// Where the surface goes from its lightest to its deepest tone, as brightnesses of the ramp.
const toneSteps = [1, 0.86, 0.72, 0.58, 0.45, 0.34];

// The materials and lights for a view, as uniforms of the shaders. The lamps keep their place
// relative to the camera, so that a solid turns under them as on a turntable. A view from
// inside is lit by the sun and the sky through the openings instead.
export function studioLight(palette, { eye, right, up, forward }, inside) {
  const ramp = new Uint8Array(lightRamp(palette).buffer);
  const uTones = toneSteps.flatMap((brightness) => {
    const start = 4 * Math.round(brightness * (rampSize - 1));
    return [0, 1, 2].map((channel) => 0.78 * decodeTable[ramp[start + channel]]);
  });
  const [background, low, mid, high] = palette.geometry.map(linear);
  const lightest = uTones.slice(0, 3);
  // A lamp at a distance, `strength` as bright on a surface at the origin that faces it.
  const lamp = (x, y, z, distance, color, strength) => {
    const length = Math.hypot(x, y, z);
    return {
      place: right.map((_, axis) => distance / length * (x * right[axis] + y * up[axis] - z * forward[axis])),
      light: scaled(color, strength * distance * distance),
    };
  };
  if (inside) {
    // Both lamps are the sun, which shares it so that every light path weighs the same.
    const place = scaled([0.48, 0.74, 0.47], 30), sun = scaled(lightOf(lightest, 0.5), 3.4 * 900);
    return {
      uTones, uBackdrop: background, uPool: [0, 0, 0], uTop: [0, 1, 0],
      uSky: scaled(lightOf(high, 0.35), 1.5), uGround: scaled(lightOf(low, 0.6), 0.45),
      uKey: scaled(sun, 2 / 3), uKeyPlace: place, uKeySize: 1.2,
      uRim: scaled(sun, 1 / 3), uRimPlace: place, uRimSize: 1.2, uNear: 0, uFog: 0.02,
    };
  }
  const key = lamp(-0.62, 0.74, 0.62, 4.2, lightOf(lightest, 0.6), 1.9);
  const rim = lamp(0.85, 0.35, -0.62, 4.2, lightOf(high, 0.3), 1.3);
  return {
    uTones, uBackdrop: background, uPool: scaled(low, 0.03), uTop: up,
    uSky: scaled(lightOf(low, 0.55), 0.2), uGround: scaled(lightOf(mid, 0.5), 0.1),
    uKey: key.light, uKeyPlace: key.place, uKeySize: 0.7,
    uRim: rim.light, uRimPlace: rim.place, uRimSize: 0.9,
    uNear: Math.hypot(...eye) - 1.2, uFog: 0.1,
  };
}

// The curve of the picture: light up to a middle tone stays as it is, so that the colors of
// the palette and the backdrop keep their values. Brighter light approaches white slowly and
// loses color only where it is very bright.
export const develop = /* glsl */ `
vec3 develop(vec3 light) {
  float peak = max(light.r, max(light.g, light.b)), rest = 1.0 - 0.55;
  if (peak < 0.55) return light;
  float shown = 1.0 - rest * rest / (peak + rest - 0.55);
  return mix(light * shown / peak, vec3(shown), 1.0 - 1.0 / (0.12 * (peak - shown) + 1.0));
}`;
