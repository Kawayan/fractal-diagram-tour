import { css, mix, paletteCache, perceived, scaled, white } from './light-mixer.js';

// The tones of a palette for figures made of lines and areas on a dark ground.

export const colorSteps = 64;

// The colors of the lines and of what lies under them, the first three by position along the
// line in `colorSteps` steps:
//   line          the plain color
//   cord(shades, contrast)  this many shades from the shadow side of a round cord to the light it
//                 catches, blended from the plain color (0) to full contrast (1)
//   ground        a quiet tone to lie under the line, with a hint of its color
//   deep, inner   the plain ground and a somewhat lighter one for the inside of closed lines
//   around(part)  veils for the bands around a line, each over the wider ones, from the widest and
//                 faintest (0) to the narrowest (1); they let the falloff of the backdrop through
//   layer(depth, light)  from the deep tone (0) to the lightest one (1), for areas, and how much
//                 light it gets where 1 is the plain tone
//   rim           a bright line around a body
export const figureColors = paletteCache(({ at, peak, rising, falling }) => {
  // Lines take the part of the gradient that stands out from a dark ground, around its peak.
  // Pure colors get more of it than the pale ones between them.
  const from = rising(0.47), to = falling(0.5);
  const samples = Array.from({ length: 256 }, (_, index) => at(from + (to - from) * (index + 0.5) / 256));
  const chromas = samples.map((color) => perceived(color).chroma);
  const pale = 0.4 * Math.max(0.01, ...chromas);
  const total = chromas.reduce((sum, chroma) => sum + chroma + pale, 0);
  let index = 0, passed = 0;
  const line = Array.from({ length: colorSteps }, (_, step) => {
    while (index < 255 && passed + chromas[index] + pale < (step + 0.5) / colorSteps * total) passed += chromas[index++] + pale;
    return scaled(samples[index], 0.84);
  });
  const dark = rising(0.27), deep = at(dark);
  // Drawings ask for the same tones again and again, in steps that nobody can tell apart.
  const layers = new Map(), layerSteps = 200;
  const layer = (depth, light = 1) => {
    const step = Math.round(layerSteps * Math.max(0, Math.min(1, depth))), lightStep = Math.round(layerSteps * light);
    const key = step + (layerSteps + 1) * lightStep;
    if (!layers.has(key)) layers.set(key, css(scaled(at(dark + (peak - dark) * step / layerSteps), lightStep / layerSteps)));
    return layers.get(key);
  };
  // The light on a cord from its edge (0) to its middle (1). The middle of each shade stands
  // for all of it, so a cord is about as bright with many shades as with few. A dark cord gets
  // a lighter edge, or it would look thinner than a pale one, and its gloss first brightens
  // its own color, since white alone would turn it chalky.
  const lit = (color, light) => {
    const { lightness } = perceived(color), shadow = 0.12 + 0.4 * Math.max(0, 0.85 - lightness);
    if (light < 0.7) return scaled(color, shadow + (1 - shadow) * (light / 0.7) ** 1.5);
    const gloss = ((light - 0.7) / 0.3) ** 1.6, brightest = Math.max(1, Math.min(2.2, 0.95 / Math.max(...color)));
    return mix(scaled(color, 1 + gloss * (brightest - 1)), white, gloss * (0.08 + 0.6 * lightness));
  };
  const cords = new Map(), contrastSteps = 32;
  const cord = (shades, contrast) => {
    const step = Math.round(contrastSteps * contrast), key = shades + 100 * step;
    if (!cords.has(key)) {
      cords.set(key, Array.from({ length: shades }, (_, shade) => {
        const light = Math.max(0, Math.min(1, 0.5 + 1.15 * ((shade + 0.5) / shades - 0.5)));
        return line.map((color) => css(mix(color, lit(color, light), step / contrastSteps)));
      }));
    }
    return cords.get(key);
  };
  return {
    cord,
    line: line.map(css),
    ground: line.map((color) => css(mix(scaled(deep, 0.7), color, 0.02))),
    deep: css(scaled(deep, 0.7)),
    inner: css(mix(deep, line[colorSteps >> 1], 0.045)),
    around: (part) => css(deep).replace(')', ` / ${0.1 + 0.25 * part})`),
    layer,
    rim: css(mix(at(peak), white, 0.45)),
  };
});
