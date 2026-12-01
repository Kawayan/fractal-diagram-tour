import { curveGenerations } from './geometric-exhibits.js';

export function encodeSharedView(diagram, palette, { x, y, level, phase }, options) {
  const params = new URLSearchParams({
    view: '1',
    diagram,
    palette: String(palette),
    x: String(x),
    y: String(y),
    level: String(level),
    phase: String(phase),
  });
  if (diagram === 'julia' && options) {
    params.set('cx', String(options.x));
    params.set('cy', String(options.y));
    params.set('cl', String(options.level));
  }
  for (const [key, [, , , legacy]] of Object.entries(exhibitOptionRanges[diagram] ?? {})) {
    params.set(key, String(options?.[key] ?? legacy));
  }
  return `#${params}`;
}

const solidOptionRanges = { yaw: [-Math.PI, Math.PI], pitch: [-1.5, 1.5], depth: [0, 4, true] };
const exhibitOptionRanges = {
  newton: { degree: [3, 5, true, 3] },
  multibrot: { power: [3, 5, true] },
  buddha: { samples: [2000, 144000, true] },
  ...Object.fromEntries(Object.entries(curveGenerations).map(([name, [min, max]]) =>
    [name, { generation: [min, max, true], progress: [0, 1] }])),
  gosper: { progress: [0, 1] },
  pythagoras: { angle: [25, 65, true] },
  dla: { seed: [0, 4294967295, true], particles: [1, 3000, true], shape: [0, 2, true, 0] },
  plant: { preset: [0, 2, true] },
  automaton: { rule: [90, 150, true] },
  flame: { preset: [0, 1, true] },
  menger: { ...solidOptionRanges, inside: [0, 1, true] },
  tetra: solidOptionRanges,
  bulb: solidOptionRanges,
  penrose: { mode: [0, 1, true] },
};

export function decodeSharedView(hash, diagrams, paletteCount) {
  // Keep externally supplied BigInts and shifts within browser memory limits.
  if (hash.length > 65536) return;
  const params = new URLSearchParams(hash.slice(1));
  if (params.get('view') !== '1') return;
  const diagram = params.get('diagram');
  if (!Object.hasOwn(diagrams, diagram)) return;
  const coordinates = ['x', 'y', 'level'].map((key) => params.get(key) ?? '');
  if (!coordinates.every((value) => /^-?\d+$/.test(value))) return;
  const paletteText = params.get('palette') ?? '';
  const phaseText = params.get('phase') ?? '';
  if (!/^\d+$/.test(paletteText) || !/^\d+(?:\.\d+)?(?:e-\d+)?$/.test(phaseText)) return;
  const palette = Number(paletteText);
  const phase = Number(phaseText);
  if (palette >= paletteCount || phase >= 1) return;
  const [x, y, level] = coordinates.map(BigInt);
  const minLevel = diagrams[diagram].pattern === undefined ? -4n : -65536n;
  const maxLevel = diagrams[diagram].maxLevel ?? 65536n;
  if (level < minLevel || level > maxLevel || (diagrams[diagram].maxLevel === level && phase > 0)) return;
  const shared = { diagram, palette, camera: { x, y, level, phase } };
  if (diagram === 'julia') {
    const parts = ['cx', 'cy', 'cl'].map((key) => params.get(key) ?? '');
    if (!parts.every((value) => /^-?\d+$/.test(value))) return;
    const [cx, cy, cl] = parts.map(BigInt);
    if (cl < -4n || cl > 65536n) return;
    shared.options = { x: cx, y: cy, level: cl };
  }
  if (Object.hasOwn(exhibitOptionRanges, diagram)) {
    shared.options = {};
    for (const [key, [min, max, integer, legacy]] of Object.entries(exhibitOptionRanges[diagram])) {
      const raw = params.get(key) ?? (legacy === undefined ? '' : String(legacy));
      if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/.test(raw)) return;
      const value = Number(raw);
      if (value < min || value > max || (integer && !Number.isInteger(value))) return;
      shared.options[key] = value;
    }
    if (diagram === 'menger' && shared.options.inside && shared.options.depth === 0) return;
    if (diagram === 'automaton' && ![90, 150].includes(shared.options.rule)) return;
  }
  return shared;
}
