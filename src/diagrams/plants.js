import { figureColors } from '../rendering/figure-colors.js';
import { addFalloff, addGlow, strokeBands } from '../rendering/light.js';
import { smooth } from './smooth.js';
import { degree, footLength, kindOf, lightX, lightY, plants, stemPath, stepsInSight, turned } from './plant-shapes.js';

// How many CSS pixels away from the leaves their shadows lie.
const shadowX = 1.4, shadowY = 2.2;

// Shoots up to the first of these sizes in CSS pixels, seen as the length of the first stem, are
// copied from sheets. From there to the second one, their leaves shrink away.
const copiedSize = 28, bareSize = 58;

// How far a size has come from one to another, evenly by octaves.
const between = (size, from, to) => smooth(Math.log2(size / from) / Math.log2(to / from));

// Adds the outline of a leaf that reaches from one point by (dx, dy), or its half on one side.
function addBlade(path, [nearAlong, nearAcross, farAlong, farAcross], x, y, dx, dy, side, whole) {
  const nx = -dy * side, ny = dx * side;
  path.moveTo(x, y);
  path.bezierCurveTo(x + nearAlong * dx + nearAcross * nx, y + nearAlong * dy + nearAcross * ny, x + farAlong * dx + farAcross * nx, y + farAlong * dy + farAcross * ny, x + dx, y + dy);
  if (whole) path.bezierCurveTo(x + farAlong * dx - farAcross * nx, y + farAlong * dy - farAcross * ny, x + nearAlong * dx - nearAcross * nx, y + nearAlong * dy - nearAcross * ny, x, y);
}

// The stems and leaves of one shoot as [path, color, opacity], with its foot at (0, 0) or where
// `sight` has it. Its size on screen decides what there is to see: thin twigs carry leaves, and
// boughs only bark.
function shootLayers({ stoutness, blade }, colors, dot, length, kind, sight) {
  const size = length / dot, layers = [];
  const addLayer = (color, opacity, pathFor) => { if (opacity > 0.02) layers.push([pathFor(), color, opacity]); };
  const cast = Math.min(0.05 * length, 7 * dot);
  addLayer(colors.deep, 0.6 * between(size, 13, 30), () => stemPath(kind, dot, length, { rise: 0.75, moveX: 0.6 * cast, moveY: cast }, sight));
  const leafy = between(size, 1.2, 2.4) * (1 - 0.22 * between(size, 8, copiedSize)) * (1 - smooth((size - copiedSize) / (bareSize - copiedSize)));
  if (leafy > 0.02) {
    // Each leaf is folded along its middle, with one half toward the light.
    const blades = (whole, moveX = 0, moveY = 0) => {
      const path = new Path2D(), grown = length * leafy;
      for (const [x, y, dx, dy] of kind.leaves) addBlade(path, blade, x * length + moveX, y * length + moveY, dx * grown, dy * grown, dx * lightY - dy * lightX > 0 ? 1 : -1, whole);
      return path;
    };
    const tone = 0.7 - 0.22 * between(size, 3, 30) + 0.08 * Math.sin(3 * kind.angle + 1.7 * kind.bend), light = 0.85 + 0.15 * Math.sin(kind.angle * degree + 0.6);
    addLayer(colors.deep, 0.6 * between(size, 10, 26), () => blades(true, shadowX * dot, shadowY * dot));
    addLayer(colors.layer(tone, 0.55 * light), 1, () => blades(true));
    addLayer(colors.layer(tone + 0.2, light), between(size, 2.5, 5), () => blades(false));
  }
  // The bark is lit from one side, in stripes that nobody sees one by one on large stems.
  const tone = 0.46 - 0.34 * between(size, 4, 128), stripes = Math.max(3, Math.min(32, Math.round(stoutness * size / 4)));
  for (let stripe = 0; stripe < stripes; stripe++) {
    const part = stripe / (stripes - 1), lit = 1 - (1 - part) ** 2;
    const opacity = stripes > 3 || !stripe ? 1 : stripe === 1 ? between(size, 4, 12) : between(size, 14, 30);
    addLayer(colors.layer(tone + 0.14 * part * part, 0.36 + 0.7 * lit), opacity, () => stemPath(kind, dot, length, { share: 1 - 0.72 * part, shift: 0.23 * part, rise: 0.75 * (1 - part) }, sight));
  }
  return layers;
}

function paintLayers(context, layers, x, y, scale = 1) {
  context.setTransform(scale, 0, 0, scale, x, y);
  for (const [path, color, opacity] of layers) {
    context.globalAlpha = opacity;
    context.fillStyle = color;
    context.fill(path);
  }
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
}

// The small shoots are painted once for each kind and copied. A sheet holds those of one
// generation, made of the shoots on the next sheet.
const sheets = [], sheetWidth = 2048;
function clearSheet(generation, height) {
  if (!sheets[generation]) {
    const canvas = document.createElement('canvas');
    canvas.width = sheetWidth;
    canvas.height = 0;
    sheets[generation] = { canvas, context: canvas.getContext('2d') };
  }
  const { canvas, context } = sheets[generation];
  if (canvas.height < height) canvas.height = 256 * Math.ceil(height / 256);
  else context.clearRect(0, 0, sheetWidth, height);
  return sheets[generation];
}

// How dark the shadow of a whole shoot is by its size. That of a larger one falls apart into
// those of its smaller shoots, its leaves and its stems.
const shadowOf = (size) => 0.6 * between(size, 3, 10) * (1 - between(size, 10, 26));

// Paints shoots of the given kinds, `length` canvas pixels long, and returns a function that
// draws one of them with its foot at a place of another canvas, scaled.
function paintSheet(plant, colors, dot, kinds, length, generation = 0) {
  const density = dot < 1.5 ? 2 : 1, next = length * plant.ratio, nextKinds = new Set();
  if (next > 1.2 * dot) for (const { shoots } of kinds) for (const list of [shoots.behind, shoots.above]) for (const [, , kind] of list) nextKinds.add(kind);
  const drawNext = nextKinds.size && paintSheet(plant, colors, dot, nextKinds, next, generation + 1);
  const shadow = shadowOf(length / dot), castX = Math.round(shadowX * dot * density), castY = Math.round(shadowY * dot * density);
  const places = new Map();
  let x = 0, y = 0, rowHeight = 0;
  for (const kind of kinds) {
    const [left, top, right, bottom] = kind.extent.map((side) => side * length * density);
    const width = Math.ceil(right - left) + 4 + castX, height = Math.ceil(bottom - top) + 4 + castY;
    if (x + width > sheetWidth) {
      x = 0;
      y += rowHeight;
      rowHeight = 0;
    }
    places.set(kind, { x, y, width, height, footX: 2 - Math.floor(left), footY: 2 - Math.floor(top) });
    x += width;
    rowHeight = Math.max(rowHeight, height);
  }
  const height = y + rowHeight, { canvas, context } = clearSheet(generation, shadow ? 2 * height : height);
  for (const [kind, { x, y, footX, footY }] of places) {
    const drawShoots = (shoots) => {
      if (drawNext) for (const [toX, toY, next] of shoots) drawNext(context, next, x + footX + toX * length * density, y + footY + toY * length * density, density);
    };
    drawShoots(kind.shoots.behind);
    paintLayers(context, shootLayers(plant, colors, dot * density, length * density, kind), x + footX, y + footY);
    drawShoots(kind.shoots.above);
  }
  if (shadow) {
    // Below, all of them again over their shadows.
    context.globalAlpha = shadow;
    context.drawImage(canvas, 0, 0, sheetWidth, height, castX, height + castY, sheetWidth, height);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-atop';
    context.fillStyle = colors.deep;
    context.fillRect(0, height, sheetWidth, height);
    context.globalCompositeOperation = 'source-over';
    context.drawImage(canvas, 0, 0, sheetWidth, height, 0, height, sheetWidth, height);
  }
  return (target, kind, footX, footY, scale) => {
    const place = places.get(kind), share = scale / density;
    target.drawImage(canvas, place.x, place.y + (shadow ? height : 0), place.width, place.height,
      footX - place.footX * share, footY - place.footY * share, place.width * share, place.height * share);
  };
}

// The whole plant rises out of the dark.
function shadeRoot({ context, width, height, dot }, plant, colors, kind, x, y, length) {
  const [dx, dy] = turned(-plant.heading, length), dark = context.createLinearGradient(x - footLength * dx, y - footLength * dy, x + 0.8 * dx, y + 0.8 * dy);
  for (const part of [0, 0.25, 0.5, 0.75, 1]) dark.addColorStop(part, colors.deep.replace(')', ` / ${(1 - part) ** 1.6})`));
  context.fillStyle = dark;
  context.fill(stemPath(kind, dot, length, {}, { x, y, width, height }));
}

// What was painted for the last picture. While that moves, the sizes of the small shoots and of
// the bare boughs are rounded to sixteenths of an octave and scaled to the real ones, so that
// most of them can be used again.
let kept = {};
function keepFor(plant, colors, dot, rootLength, moving) {
  const length = moving ? 2 ** (Math.round(16 * Math.log2(rootLength)) / 16) : rootLength;
  if (kept.plant !== plant || kept.colors !== colors || kept.dot !== dot || kept.length !== length) {
    kept = { plant, colors, dot, length, boughs: new Map(), kinds: new Set() };
  }
  return kept;
}

export function drawPlant(frame) {
  const { context, width, height, dot, unit, options, moving, palette, project, visible } = frame;
  const plant = plants[options.preset], colors = figureColors(palette), rootLength = plant.length * unit;
  const keep = keepFor(plant, colors, dot, rootLength, moving), scale = rootLength / keep.length, twigs = new Map();
  const layersFor = (known, length, kind) => {
    const name = `${kind.name}:${Math.round(length)}`;
    if (!known.has(name)) known.set(name, shootLayers(plant, colors, dot, length, kind));
    return known.get(name);
  };
  const painterFor = (x, y, length, kind) => {
    if (length <= copiedSize * dot) return () => keep.drawSmall(context, kind, x, y, scale);
    if (length <= bareSize * dot) return () => paintLayers(context, layersFor(twigs, length, kind), x, y);
    // Bare boughs often reach around the picture without a stem in it.
    const sight = { x, y, width, height };
    if (!kind.lines.some((line) => stepsInSight(line, kind.direction, length, sight))) return null;
    if (length <= 4 * Math.max(width, height)) return () => paintLayers(context, layersFor(keep.boughs, length / scale, kind), x, y, scale);
    return () => paintLayers(context, shootLayers(plant, colors, dot, length, kind, sight), 0, 0);
  };
  // Shoots from back to front.
  const shoots = [], smallKinds = new Set();
  let smallest;
  const collect = (x, y, generation, kind) => {
    const length = rootLength * plant.ratio ** generation, [left, top, right, bottom] = kind.extent;
    if (!visible(x + left * length, y + top * length, x + right * length, y + bottom * length)) return;
    const small = length <= copiedSize * dot, collectAll = (shoots) => {
      for (const [toX, toY, next] of small ? [] : shoots) collect(x + toX * length, y + toY * length, generation + 1, next);
    };
    collectAll(kind.shoots.behind);
    shoots.push({ x, y, length, kind, paint: painterFor(x, y, length, kind) });
    collectAll(kind.shoots.above);
    if (small) {
      smallKinds.add(kind);
      smallest = generation;
    }
  };
  collect(...project(plant.x, plant.y), 0, kindOf(plant, 0, plant.stems[0][0][2]));
  if (keep.smallest !== smallest || [...smallKinds].some((kind) => !keep.kinds.has(kind))) {
    for (const kind of smallKinds) keep.kinds.add(kind);
    keep.smallest = smallest;
    keep.drawSmall = paintSheet(plant, colors, dot, keep.kinds, keep.length * plant.ratio ** smallest);
  }
  // The bands follow the main stems. Those of the smallest shoots grow out of the others.
  strokeBands(frame, colors.around, (reach) => {
    const path = new Path2D();
    for (const { x, y, length, kind } of shoots) {
      const grown = length * between(length / dot, 14, 28);
      if (grown < 0.09 * reach) continue;
      path.moveTo(x, y);
      for (const [toX, toY] of kind.ends) path.lineTo(x + toX * grown, y + toY * grown);
    }
    return path;
  });
  for (const { x, y, length, kind, paint } of shoots) {
    paint?.();
    if (paint && length === rootLength) shadeRoot(frame, plant, colors, kind, x, y, length);
  }
  addFalloff(frame);
  addGlow(frame, { strength: 0.2 });
}
