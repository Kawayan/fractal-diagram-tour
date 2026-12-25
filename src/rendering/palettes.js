// Each palette colors every kind of exhibit from one set of hues:
//   cycle     cyclic gradient of the escape-time images as [position, color] stops,
//             from dark through light and back to the same dark
//   peak      position of its lightest stop; up to there the gradient also serves as the
//             dark-to-light ramp of densities
//   ink       the interior of the sets and the darkest tone behind a picture
//   geometry  [background, low, mid, high, edge] of the drawings on Canvas 2D and the solids
//   accent    the color of the controls while the palette is in use
//   wall      the color of the room around the picture
export const palettes = [
  {
    label: 'オーロラ', accent: '#b9a2ff', wall: '#241d3a', ink: 0x05040f, peak: 0.60,
    cycle: [[0, 0x0a0a26], [0.17, 0x33248f], [0.34, 0x7a5af5], [0.49, 0xf078c2],
      [0.60, 0xffe0ef], [0.71, 0xa5fbf1], [0.85, 0x1b8a9c], [1, 0x0a0a26]],
    geometry: ['#090b1a', '#7655f4', '#ee6abb', '#a5fbf1', '#050710'],
  },
  {
    label: 'サンセット', accent: '#ff9a71', wall: '#33192b', ink: 0x0d0410, peak: 0.72,
    cycle: [[0, 0x1b0a20], [0.16, 0x641b52], [0.33, 0xd2355b], [0.48, 0xff7a4f],
      [0.62, 0xffc56c], [0.72, 0xfff1d2], [0.85, 0xa95a8c], [1, 0x1b0a20]],
    geometry: ['#180b18', '#9b366a', '#ff7959', '#ffdda0', '#0b050d'],
  },
  {
    label: '深海', accent: '#43dce1', wall: '#0c2838', ink: 0x01060d, peak: 0.63,
    cycle: [[0, 0x031022], [0.18, 0x0b3678], [0.35, 0x1478c9], [0.50, 0x2dddd0],
      [0.63, 0xd6ffe8], [0.76, 0x54b89b], [0.89, 0x0e4a62], [1, 0x031022]],
    geometry: ['#071324', '#2364e8', '#2dddd0', '#d0ffad', '#030912'],
  },
  {
    label: '氷晶', accent: '#8cc3ff', wall: '#1f2839', ink: 0x03060f, peak: 0.55,
    cycle: [[0, 0x070d20], [0.20, 0x27457f], [0.38, 0x78b8ff], [0.55, 0xf5fcff],
      [0.70, 0xaecbea], [0.85, 0x46598f], [1, 0x070d20]],
    geometry: ['#080e21', '#3656ab', '#78b8ff', '#e0f3ff', '#040916'],
  },
  {
    label: '琥珀', accent: '#f9b13a', wall: '#301f12', ink: 0x0c0502, peak: 0.67,
    cycle: [[0, 0x1b0c04], [0.18, 0x672a08], [0.37, 0xc9640f], [0.54, 0xf9a91c],
      [0.67, 0xfff0bd], [0.81, 0xa4531b], [1, 0x1b0c04]],
    geometry: ['#211005', '#9e480b', '#f8a519', '#ffebaa', '#0e0602'],
  },
  {
    label: 'モノクロ', accent: '#d6d6d6', wall: '#242424', ink: 0x040404, peak: 0.54,
    cycle: [[0, 0x0a0a0a], [0.26, 0x555555], [0.54, 0xfcfcfc], [0.78, 0x707070], [1, 0x0a0a0a]],
    geometry: ['#151515', '#777777', '#bcbcbc', '#ffffff', '#080808'],
  },
  {
    label: '蒼光', accent: '#6fb0ff', wall: '#161c3f', ink: 0x020208, peak: 0.74,
    cycle: [[0, 0x030315], [0.18, 0x0a0f58], [0.35, 0x2030d8], [0.51, 0x2a86ff],
      [0.64, 0xb4efff], [0.74, 0xfff4c7], [0.86, 0x4338a8], [1, 0x030315]],
    geometry: ['#040518', '#2637cf', '#379bff', '#e4f8ff', '#02030c'],
  },
  {
    label: '金環', accent: '#ffc83a', wall: '#2b1733', ink: 0x0a0416, peak: 0.80,
    cycle: [[0, 0x26104a], [0.14, 0x741d3c], [0.29, 0xf24a0c], [0.47, 0xffa00e],
      [0.63, 0xffdd2e], [0.73, 0xfffdc4], [0.80, 0xfff8ea], [0.90, 0x3b3a88], [1, 0x26104a]],
    geometry: ['#0e0927', '#f05116', '#ffd833', '#fffbd2', '#070414'],
  },
];
