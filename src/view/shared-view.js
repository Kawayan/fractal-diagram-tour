import { classicMinLevel, diagrams } from '../diagrams/diagram-catalog.js';
import { viewUnit } from './classic-view.js';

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
  for (const [key, { legacy }] of Object.entries(diagrams[diagram]?.options ?? {})) {
    params.set(key, String(options?.[key] ?? legacy));
  }
  return `#${params}`;
}

export function decodeSharedView(hash, diagramCatalog, paletteCount) {
  // Keep externally supplied BigInts and shifts within browser memory limits.
  if (hash.length > 65536) return;
  const params = new URLSearchParams(hash.slice(1));
  if (params.get('view') !== '1') return;
  const diagram = params.get('diagram');
  if (!Object.hasOwn(diagramCatalog, diagram)) return;
  const coordinates = ['x', 'y', 'level'].map((key) => params.get(key) ?? '');
  if (!coordinates.every((value) => /^-?\d+$/.test(value))) return;
  const paletteText = params.get('palette') ?? '';
  const phaseText = params.get('phase') ?? '';
  if (!/^\d+$/.test(paletteText) || !/^\d+(?:\.\d+)?(?:e-\d+)?$/.test(phaseText)) return;
  const palette = Number(paletteText);
  const phase = Number(phaseText);
  if (palette >= paletteCount || phase >= 1) return;
  const [x, y, level] = coordinates.map(BigInt);
  const exhibit = diagramCatalog[diagram];
  const minLevel = exhibit.pattern === undefined ? classicMinLevel : -65536n;
  const maxLevel = exhibit.maxLevel ?? 65536n;
  if (level < minLevel || level > maxLevel || (exhibit.maxLevel === level && phase > 0)) return;
  // Nobody gets this far away from an exhibit; some of them could not be drawn there.
  const far = viewUnit << level + 32n;
  if (exhibit.pattern === undefined && [x, y].some((value) => value > far || value < -far)) return;
  const shared = { diagram, palette, camera: { x, y, level, phase } };
  if (diagram === 'julia') {
    const parts = ['cx', 'cy', 'cl'].map((key) => params.get(key) ?? '');
    if (!parts.every((value) => /^-?\d+$/.test(value))) return;
    const [cx, cy, cl] = parts.map(BigInt);
    if (cl < classicMinLevel || cl > 65536n) return;
    const limit = viewUnit << (cl + 32n);
    if ([cx, cy].some((value) => value > limit || value < -limit)) return;
    shared.options = { x: cx, y: cy, level: cl };
  }
  if (exhibit.options) {
    shared.options = {};
    for (const [key, { min, max, integer, choices, legacy }] of Object.entries(exhibit.options)) {
      // Only fields that were absent from older links have a legacy value.
      const raw = params.get(key) ?? (legacy === undefined ? '' : String(legacy));
      if (!/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/.test(raw)) return;
      const value = Number(raw);
      const valid = choices ? Object.hasOwn(choices, value)
        : value >= min && value <= max && (!integer || Number.isInteger(value));
      if (!valid) return;
      shared.options[key] = value;
    }
    if (exhibit.validOptions && !exhibit.validOptions(shared.options)) return;
  }
  return shared;
}
