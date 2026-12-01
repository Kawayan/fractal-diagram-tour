export function encodeSharedView(diagram, palette, { x, y, level, phase }) {
  const params = new URLSearchParams({
    view: '1',
    diagram,
    palette: String(palette),
    x: String(x),
    y: String(y),
    level: String(level),
    phase: String(phase),
  });
  return `#${params}`;
}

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
  if (level < minLevel || level > 65536n) return;
  return { diagram, palette, camera: { x, y, level, phase } };
}
