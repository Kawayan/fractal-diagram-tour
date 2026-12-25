import { alignFrame, placeFrame } from './frames.js';
import { areaOf, covers, intersect, subtract } from './regions.js';

// ms in which a new picture, or a new part of one, replaces what was there.
const fadeTime = 110;
// A picture that ends inside the view is blended with those below over this share of the height.
const softEdge = 0.05;
const softSteps = 6;
// A picture whose pixels are smaller than this on the canvas gives way to coarser ones, and is
// gone at the second size.
const small = 0.32, smallest = 0.22;
// Pictures whose pixels are larger than this show nothing but a blur.
const largest = 48;
// Below this ratio, reduced pictures need more than their nearest pixels to stay smooth. That
// is slow without a GPU. ('high' is hardly better, and browsers take 0.2 s to prepare it.)
const reduced = 0.7;
// Finer pictures than one that fills the view add to it only if its pixels are larger than those
// of the canvas, and in full from this size on. One without antialiasing counts as this large.
const enlarged = 1.1;
// Edges closer than this to a border, in pixels, count as lying on it.
const slack = 0.6;

// Some exhibits show the same view in several panes, over the shorter side of each.
const paneFrame = (frame, pane) => ({
  view: frame.view, scale: frame.scale * pane.height / Math.min(pane.width, pane.height), width: pane.width, height: pane.height,
});

// The panes of a view, each with a function that tells where a picture lies in it.
function panesFor({ width, height, ...onto }, panesOf) {
  const whole = { x: 0, y: 0, width, height };
  const panes = panesOf ? panesOf(width, height) : [whole];
  return panes.map((pane, index) => {
    const target = panesOf ? paneFrame({ width, height, ...onto }, pane) : { width, height, ...onto };
    return {
      ...pane,
      locate({ frame, whole }) {
        const part = panesOf ? panesOf(frame.width, frame.height)[index] : whole;
        const source = panesOf ? paneFrame(frame, part) : frame;
        // In whole pixels where that is possible, so that nothing is blurred.
        const even = alignFrame(source, target), place = even ? { ratio: 1, ...even } : placeFrame(source, target);
        return place?.ratio < largest ? { part, even: Boolean(even), ratio: place.ratio, x: place.x + pane.x, y: place.y + pane.y } : undefined;
      },
    };
  });
}

// The pictures that show something of a pane, from the coarsest to the finest. `hides` is
// set for those that leave nothing of the pane open.
function arrange(pictures, pane) {
  const layers = [];
  for (const picture of pictures) {
    const place = picture.canvas && pane.locate(picture);
    if (!place) continue;
    const { ratio, x, y, part } = place;
    const right = x + ratio * part.width, bottom = y + ratio * part.height;
    if (!intersect({ x, y, width: right - x, height: bottom - y }, pane)) continue;
    const fills = x < pane.x + slack && y < pane.y + slack && right > pane.x + pane.width - slack && bottom > pane.y + pane.height - slack;
    // The pixels of the picture whose middle lies in the pane.
    const first = (from, start) => Math.max(0, Math.ceil((from - start) / ratio - 0.5));
    const last = (to, start, size) => Math.min(size, Math.floor((to - start) / ratio + 0.5));
    const left = first(pane.x, x), top = first(pane.y, y);
    const seen = {
      x: part.x + left, y: part.y + top,
      width: last(pane.x + pane.width, x, part.width) - left, height: last(pane.y + pane.height, y, part.height) - top,
    };
    layers.push({ picture, ...place, seen, coarseness: ratio * (1 + picture.grain), hides: fills && picture.covers(seen) });
  }
  return layers.sort((a, b) => b.coarseness - a.coarseness);
}

const clamp = (value) => Math.min(1, Math.max(0, value));

const progress = (now, start) => Math.min(1, (now - start) / fadeTime);

// How much finer pictures add to one that fills the view, from 0 to 1.
function useOver({ picture, coarseness, seen }) {
  return clamp((coarseness * (picture.isFine(seen) ? 1 : enlarged) - 1) / (enlarged - 1));
}

// Follows a value that may jump, no faster than a picture fades in.
function approach(last, value, now) {
  if (!last) return { value, now };
  const step = (now - last.now) / fadeTime;
  return { value: Math.min(last.value + step, Math.max(last.value - step, value)), now };
}

const nothing = { x: 0, y: 0, width: 0, height: 0 };

// The whole pixels of a pane that a picture reaches, as [left, top, right, bottom], and the width
// of the soft edge on each of these sides.
function reachOf({ part, ratio, x, y }, pane) {
  const right = pane.x + pane.width, bottom = pane.y + pane.height;
  const bounds = [
    Math.max(pane.x, Math.ceil(x - slack)), Math.max(pane.y, Math.ceil(y - slack)),
    Math.min(right, Math.floor(x + ratio * part.width + slack)), Math.min(bottom, Math.floor(y + ratio * part.height + slack)),
  ];
  const gaps = [bounds[0] - pane.x, bounds[1] - pane.y, right - bounds[2], bottom - bounds[3]].map((gap) => Math.min(softEdge * pane.height, gap));
  return { bounds, gaps: gaps.some((gap) => gap >= 1) ? gaps : undefined };
}

// The bounds without a share of the soft edges.
const inset = ([left, top, right, bottom], gaps, share) => [
  Math.min(right, left + Math.round(gaps[0] * share)), Math.min(bottom, top + Math.round(gaps[1] * share)),
  Math.max(left, right - Math.round(gaps[2] * share)), Math.max(top, bottom - Math.round(gaps[3] * share)),
];

// The largest rectangle of a pane in which nothing is seen through a layer at full strength.
function solidPart(layer, pane, now) {
  const { picture, part, ratio, x, y, even } = layer, { bounds, gaps } = reachOf(layer, pane);
  const [left, top, right, bottom] = gaps ? inset(bounds, gaps, 1) : bounds;
  const inner = { x: left, y: top, width: right - left, height: bottom - top };
  if (!picture.known) return inner;
  const fading = picture.fresh.filter(({ born }) => progress(now, born ?? now) < 1).map(({ rect }) => rect);
  // Smoothing takes in the pixels next to a part that is missing.
  const margin = even ? 0 : ratio;
  let most = nothing;
  for (const rect of subtract(picture.known, fading)) {
    const start = (from) => from > 0 ? Math.ceil(from * ratio + margin) : -Infinity;
    const end = (to, size) => to < size ? Math.floor(to * ratio - margin) : Infinity;
    const from = { x: start(rect.x), y: start(rect.y) }, to = { x: end(rect.x + rect.width, part.width), y: end(rect.y + rect.height, part.height) };
    const x0 = Math.max(inner.x, Math.ceil(x + from.x)), y0 = Math.max(inner.y, Math.ceil(y + from.y));
    const width = Math.min(right, Math.floor(x + to.x)) - x0, height = Math.min(bottom, Math.floor(y + to.y)) - y0;
    if (width > 0 && height > 0 && width * height > areaOf([most])) most = { x: x0, y: y0, width, height };
  }
  return most;
}

// Draws pictures as they look from another view: the coarse ones first, finer ones on top.
//   ink      the color of places that no picture shows
//   panesOf  gives the panes of a picture of some size, for exhibits that have several
//   fade     whether new pictures and parts fade in
// Returns whether something is still fading in.
export function compose(context, pictures, onto, { ink, panesOf, now, fade = true }) {
  let fading = false;
  for (const pane of panesFor(onto, panesOf)) {
    const layers = arrange(pictures, pane);
    const enough = layers.some(({ hides, ratio }) => hides && ratio >= small);
    // Whether the pane is filled by what has been drawn so far. Over nothing, there is no fade.
    let filled = false;
    const births = layers.map(({ picture, hides }) => {
      const born = picture.born ?? (fade && filled ? now : -Infinity);
      filled ||= hides;
      return born;
    });
    const strengths = layers.map(({ ratio }, index) => {
      return progress(now, births[index]) * (enough ? clamp((ratio - smallest) / (small - smallest)) : 1);
    });
    const fillsPane = ({ hides }, index) => hides && strengths[index] === 1;
    // A finished picture on the grid of the view is the best there is. Finer ones on their way
    // from another view may lie above it, but they lack the antialiasing.
    const finished = layers.findLastIndex((layer, index) => layer.even && fillsPane(layer, index) && layer.picture.isFine(layer.seen));
    const base = finished < 0 ? layers.findLastIndex(fillsPane) : finished;
    for (let index = base + 1; index < layers.length; index++) {
      const { picture } = layers[index], use = base < 0 ? 1 : useOver(layers[base]);
      picture.use = fade ? approach(picture.use, use, now) : { value: use, now };
      if (picture.use.value !== use) fading = true;
      strengths[index] *= picture.use.value;
    }
    const solids = layers.map((layer, index) => strengths[index] === 1 ? solidPart(layer, pane, now) : nothing);
    // What is seen of each layer through those above it.
    const openings = layers.map((_, index) => {
      const cover = solids.slice(index + 1).reduce((most, solid) => areaOf([solid]) > areaOf([most]) ? solid : most, nothing);
      return subtract([pane], [cover]);
    });
    if (!solids.some((solid) => covers([solid], pane))) {
      context.globalAlpha = 1;
      context.fillStyle = ink;
      context.fillRect(pane.x, pane.y, pane.width, pane.height);
    }
    filled = false;
    for (const [index, layer] of layers.entries()) {
      if (!openings[index].length) continue;
      const { picture } = layer, start = fade && filled ? now : -Infinity;
      picture.born ??= births[index];
      if (!filled) picture.fresh?.forEach((part) => { part.born = -Infinity; });
      if (strengths[index] > 0) {
        for (const opening of openings[index]) {
          context.save();
          context.beginPath();
          context.rect(opening.x, opening.y, opening.width, opening.height);
          context.clip();
          fading = drawLayer(context, layer, pane, opening, strengths[index], now, start) || fading;
          context.restore();
        }
        if (picture.fresh?.length) picture.fresh = picture.fresh.filter(({ born }) => progress(now, born) < 1);
      }
      if (progress(now, picture.born) < 1) fading = true;
      filled ||= layer.hides;
    }
  }
  context.globalAlpha = 1;
  context.imageSmoothingEnabled = true;
  return fading;
}

// Draws what is seen of a layer in a rectangle of the pane. Parts and versions that are drawn
// for the first time begin to fade in at `start`.
function drawLayer(context, layer, pane, opening, strength, now, start) {
  const { picture, even, ratio } = layer;
  context.imageSmoothingEnabled = !even;
  context.imageSmoothingQuality = ratio < reduced ? 'medium' : 'low';
  if (picture.fresh?.length) {
    for (const part of picture.fresh) part.born ??= start;
    if (even && picture.fresh.some(({ born }) => progress(now, born) < 1)) {
      drawParts(context, layer, opening, strength, now);
      return true;
    }
  }
  if (picture.older) {
    picture.changed ??= start;
    const change = progress(now, picture.changed);
    if (change < 1) {
      drawSoft(context, picture.older.canvas, layer, pane, opening, strength);
      drawSoft(context, picture.canvas, layer, pane, opening, strength * change);
      return true;
    }
    picture.forgetOlder();
  }
  drawSoft(context, picture.canvas, layer, pane, opening, strength);
  return false;
}

// Draws a picture whose parts arrive one after the other, each fading in for itself.
function drawParts(context, { picture, x, y }, opening, strength, now) {
  const { canvas, known, fresh } = picture;
  const put = (rect, alpha) => {
    const seen = intersect({ ...rect, x: rect.x + x, y: rect.y + y }, opening);
    if (!seen) return;
    context.globalAlpha = alpha;
    context.drawImage(canvas, seen.x - x, seen.y - y, seen.width, seen.height, seen.x, seen.y, seen.width, seen.height);
  };
  const fading = fresh.filter(({ born }) => progress(now, born) < 1);
  for (const rect of subtract(known, fading.map(({ rect }) => rect))) put(rect, strength);
  for (const { rect, born } of fading) put(rect, strength * progress(now, born));
}

// Draws a picture whose edges inside the pane are blended with what lies below. The blend gets
// narrower as an edge comes near the border of the pane, so that nothing changes at once when
// the picture fills it.
function drawSoft(context, canvas, layer, pane, opening, strength) {
  const { part, ratio, x, y } = layer, { bounds, gaps } = reachOf(layer, pane);
  const draw = (x0, y0, x1, y1, alpha) => {
    if (x1 <= x0 || y1 <= y0 || !intersect({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, opening)) return;
    context.globalAlpha = alpha;
    const left = Math.max(0, (x0 - x) / ratio), top = Math.max(0, (y0 - y) / ratio);
    context.drawImage(canvas,
      part.x + left, part.y + top, Math.min(part.width, (x1 - x) / ratio) - left, Math.min(part.height, (y1 - y) / ratio) - top,
      x0, y0, x1 - x0, y1 - y0);
  };
  if (!gaps) return draw(...bounds, strength);
  let outer = bounds;
  for (let step = 1; step <= softSteps; step++) {
    const inner = inset(bounds, gaps, step / softSteps), share = (step - 0.5) / softSteps;
    const alpha = strength * share * share * (3 - 2 * share);
    draw(outer[0], outer[1], outer[2], inner[1], alpha);
    draw(outer[0], inner[3], outer[2], outer[3], alpha);
    draw(outer[0], inner[1], inner[0], inner[3], alpha);
    draw(inner[2], inner[1], outer[2], inner[3], alpha);
    outer = inner;
  }
  draw(...outer, strength);
}

// Whether one of the pictures fills the view, in every pane of it.
export const fills = (pictures, onto, panesOf) => panesFor(onto, panesOf).every((pane) => arrange(pictures, pane).some(({ hides }) => hides));

// How well pictures show a view: the size of the coarsest picture pixel, in pixels of the view,
// that is seen at some places spread over it. Infinity means that one of them has no picture.
export function assess(pictures, onto, panesOf, places = 9) {
  const [pane] = panesFor(onto, panesOf);
  const layers = [];
  for (const picture of pictures) {
    const place = picture.canvas && pane.locate(picture);
    if (place) layers.push({ picture, ...place, coarseness: Math.max(1, place.ratio) * (1 + picture.grain) });
  }
  layers.sort((a, b) => a.coarseness - b.coarseness);
  const at = (position, start, ratio, size) => {
    const pixel = (position - start) / ratio;
    return pixel > -slack / ratio && pixel < size + slack / ratio ? Math.min(size - 0.001, Math.max(0, pixel)) : NaN;
  };
  let coarsest = 0;
  for (let row = 0; row < places; row++) {
    for (let column = 0; column < places; column++) {
      const x = pane.x + 0.5 + (pane.width - 1) * column / (places - 1), y = pane.y + 0.5 + (pane.height - 1) * row / (places - 1);
      const best = layers.find(({ picture, part, ratio, x: left, y: top }) =>
        picture.has(part.x + at(x, left, ratio, part.width), part.y + at(y, top, ratio, part.height)));
      if (!best) return Infinity;
      coarsest = Math.max(coarsest, best.coarseness);
    }
  }
  return coarsest;
}
