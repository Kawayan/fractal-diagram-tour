import { fromOklab, toOklab } from '../rendering/color-ramp.js';

const parse = (hex) => Number.parseInt(hex.slice(1), 16);

// The colors of the room, all made from the wall and the accent of a palette. Choosing a
// palette repaints the room, and the picture stays the darkest and the brightest thing in it.
export function themeOf({ wall, accent }) {
  const [lightness, a, b] = toOklab(parse(wall));
  const chroma = Math.hypot(a, b) || 1;
  const tone = (light, colorfulness) => {
    const scale = Math.min(1, colorfulness / chroma);
    return fromOklab([light, a * scale, b * scale]);
  };
  return {
    wall,
    raised: tone(lightness + 0.055, chroma),
    sunken: tone(lightness - 0.065, chroma),
    line: tone(lightness + 0.17, chroma),
    // The outline of a control has to stand out from the wall by itself.
    edge: tone(0.60, 0.05),
    text: tone(0.955, 0.012),
    soft: tone(0.80, 0.03),
    accent,
    'on-accent': tone(0.17, 0.04),
  };
}

export function applyTheme(palette, root = document.documentElement) {
  const theme = themeOf(palette);
  for (const [name, color] of Object.entries(theme)) root.style.setProperty(`--${name}`, color);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme.wall);
}
