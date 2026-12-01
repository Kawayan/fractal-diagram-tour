// The patterned renderers share raw RGB values. The classic renderers
// use CSS gradients for geometry and a hue ramp for Mandelbrot escape times.
export const patternHighlight = [0.92, 0.95, 1.00];

export const palettes = [
  {
    pattern: [[0.065, 0.045, 0.18], [0.39, 0.20, 0.93], [0.97, 0.30, 0.66], [0.30, 0.93, 0.94]],
    geometry: ['#090b1a', '#7655f4', '#ee6abb', '#a5fbf1'],
    escape: [260, 40],
  },
  {
    pattern: [[0.15, 0.045, 0.14], [0.65, 0.17, 0.52], [1.00, 0.31, 0.30], [1.00, 0.79, 0.37]],
    geometry: ['#180b18', '#9b366a', '#ff7959', '#ffdda0'],
    escape: [322, 410],
  },
  {
    pattern: [[0.025, 0.085, 0.20], [0.17, 0.34, 0.94], [0.12, 0.82, 0.77], [0.76, 1.00, 0.60]],
    geometry: ['#071324', '#2364e8', '#2dddd0', '#d0ffad'],
    escape: [220, 166],
  },
  {
    pattern: [[0.025, 0.04, 0.12], [0.18, 0.31, 0.63], [0.42, 0.68, 1.00], [0.86, 0.95, 1.00]],
    geometry: ['#080e21', '#3656ab', '#78b8ff', '#e0f3ff', '#040916'],
    escape: [102, 36],
  },
  {
    pattern: [[0.14, 0.065, 0.02], [0.53, 0.23, 0.04], [0.94, 0.53, 0.08], [1.00, 0.91, 0.56]],
    geometry: ['#211005', '#9e480b', '#f8a519', '#ffebaa', '#0e0602'],
    escape: [304, 49],
  },
  {
    pattern: [[0.055, 0.055, 0.055], [0.31, 0.31, 0.31], [0.71, 0.71, 0.71], [1.00, 1.00, 1.00]],
    highlight: [1, 1, 1],
    geometry: ['#151515', '#777777', '#bcbcbc', '#ffffff', '#080808'],
    escape: [0, 0, 0],
  },
  {
    pattern: [[0.015, 0.015, 0.10], [0.06, 0.10, 0.76], [0.08, 0.60, 1], [0.64, 0.92, 1]],
    geometry: ['#040518', '#2637cf', '#379bff', '#e4f8ff'],
    escape: {
      frequency: 0.165,
      stops: [[0, 0x030315], [0.20, 0x070a42], [0.36, 0x2025cf], [0.52, 0x247bff],
        [0.65, 0xb4efff], [0.76, 0xfff4c7], [0.87, 0x453aac], [1, 0x030315]],
    },
  },
  {
    pattern: [[0.09, 0.04, 0.15], [0.80, 0.18, 0.02], [1, 0.60, 0.04], [1, 0.91, 0.54]],
    highlight: [1, 0.99, 0.83],
    geometry: ['#0e0927', '#f05116', '#ffd833', '#fffbd2'],
    escape: {
      frequency: 0.19,
      offset: -0.19,
      stops: [[0, 0x29124d], [0.14, 0x6f1e40], [0.30, 0xf24a0c], [0.50, 0xff9d0b],
        [0.67, 0xffdb29], [0.77, 0xfffdbd], [0.83, 0xfff8ea], [0.91, 0x3c3b85], [1, 0x29124d]],
    },
  },
];
