import { classicMinLevel, diagrams, worldSpan } from '../diagrams/diagram-catalog.js';
import { toViewFixed, viewUnit } from './classic-view.js';
import { patternUnit, toPatternFixed } from './pattern-view.js';

// A view is { x, y, level, phase }: the zoom level is level + phase, with a whole BigInt
// level and a phase from 0 to 1, and x and y are the center in fixed point, in units that
// shrink by half with every level. So a view is as exact at 2^10000 as at the start.
// Views are never changed in place.

// How an exhibit maps to the screen: the height of the view at zoom level 0 in world units,
// the vertical stretch, the zoom limits, and the fixed-point units of its coordinates.
export function cameraOf(name, aspect) {
  const { pattern, yScale = 1, maxLevel } = diagrams[name];
  return pattern === undefined
    ? { height: worldSpan(name, aspect), yScale, minLevel: classicMinLevel, maxLevel, toFixed: toViewFixed, unit: viewUnit }
    // The shorter side of the picture is the unit of the screen patterns.
    : { height: Math.max(1, 1 / aspect), yScale: 1, toFixed: toPatternFixed, unit: patternUnit };
}

// The zoom level as one number, precise enough for text and motion but not for the center.
export const zoomLevel = ({ level, phase }) => Number(level) + phase;

export const shift = (value, levels) => levels < 0n ? value >> -levels : value << levels;

// A view of a point in world coordinates.
export function viewAt(x, y, zoom, { toFixed }) {
  const [whole, phase] = splitLevel(zoom), level = BigInt(whole);
  return { x: shift(toFixed(x), level), y: shift(toFixed(y), level), level, phase };
}

// Moves the view over the exhibit. Distances on the screen are in heights of the screen,
// from the center to the right and up.
export function panView(view, { height, yScale, toFixed }, screenX, screenY) {
  const scale = height * 2 ** -view.phase;
  return { ...view, x: view.x + toFixed(screenX * scale), y: view.y + toFixed(screenY * scale / yScale) };
}

// Splits a zoom level into its whole part and the phase. Rounding can bring the phase of a
// number just below a whole one to 1, which would not be a valid view.
export function splitLevel(zoom) {
  const whole = Math.floor(zoom), phase = zoom - whole;
  return phase < 1 ? [whole, phase] : [whole + 1, 0];
}

// Zooms by some levels, within the limits of the exhibit, around a point of the screen.
export function zoomView(view, camera, levels, screenX = 0, screenY = 0) {
  const { height, yScale, minLevel, maxLevel, toFixed } = camera;
  let target = view.phase + levels;
  if (minLevel !== undefined) target = Math.max(target, Number(minLevel - view.level));
  if (maxLevel !== undefined) target = Math.min(target, Number(maxLevel - view.level));
  const [whole, phase] = splitLevel(target), step = BigInt(whole);
  const change = height * (2 ** -view.phase - 2 ** -target);
  return {
    x: shift(view.x + toFixed(screenX * change), step),
    y: shift(view.y + toFixed(screenY * change / yScale), step),
    level: view.level + step,
    phase,
  };
}

// The view that shows a point at a place of the screen. A point is { x, y, level } in fixed
// point, like the center of a view, so it can be as exact as any depth needs.
export function viewOfPoint(point, { height, yScale, toFixed }, { level, phase }, screenX = 0, screenY = 0) {
  const scale = height * 2 ** -phase, steps = level - point.level;
  return {
    x: shift(point.x, steps) - toFixed(screenX * scale),
    y: shift(point.y, steps) - toFixed(screenY * scale / yScale),
    level,
    phase,
  };
}

// Where a point is on the screen, in heights of the screen from the center.
export function screenOfPoint(point, { height, yScale, unit }, { x, y, level, phase }) {
  const scale = height * 2 ** -phase * Number(unit), steps = level - point.level;
  return [Number(shift(point.x, steps) - x) / scale, Number(shift(point.y, steps) - y) * yScale / scale];
}
