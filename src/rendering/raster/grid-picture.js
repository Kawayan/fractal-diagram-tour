import { alignFrame, cutFrame } from './frames.js';
import { costOf, learnCost } from './pace.js';
import { createSurface, describe, nextNumber, release } from './pictures.js';
import { areaOf, covers, createRegion, intersect, subtract } from './regions.js';

// Rows are handed out in multiples of this, which suits renderers that work in square tiles.
const rowUnit = 16;
// ms that a worker should spend on one band of rows.
const shortestBand = 4, longestBand = 28;
// While the view moves, whole squares of the grid of pixels are computed at its edges.
const latticeSize = 64;

const move = (rect, { x, y }) => ({ ...rect, x: rect.x + x, y: rect.y + y });

// The smallest rectangle around another one that begins and ends on the lattice.
function widen({ x, y, width, height }) {
  const down = (value) => Math.floor(value / latticeSize) * latticeSize, up = (value) => Math.ceil(value / latticeSize) * latticeSize;
  return { x: down(x), y: down(y), width: up(x + width) - down(x), height: up(y + height) - down(y) };
}

// A picture whose pixels do not depend on each other. Its canvas is a window on an endless
// grid of pixels: want(area) computes what is not there yet, so that after a move only the
// new edge is computed, and moveTo(area) takes the window to another place.
export function createGridPicture({ pool, request, frame, sizes, purpose, firstPass = 1, background = false, onChange, onError }) {
  let { canvas, context } = createSurface(frame.width, frame.height);
  let whole = { x: 0, y: 0, width: frame.width, height: frame.height };
  let known = createRegion(), refined = createRegion();
  const tasks = new Set();
  // Bands with one sample per pixel. The worker that made them can refine them faster.
  const rough = new Set();

  function layOut(rect) {
    // Antialiasing looks at the neighbors of a pixel, so a part of the grid takes in one more row
    // and column on each side.
    const border = rect.width === whole.width && rect.height === whole.height ? 0 : 1;
    const outer = { x: rect.x - border, y: rect.y - border, width: rect.width + 2 * border, height: rect.height + 2 * border };
    const part = cutFrame(picture.frame, outer), number = nextNumber();
    const rowTime = costOf(request.name, 1) * outer.width;
    const even = outer.height / (3 * pool.size);
    const units = Math.max(1, Math.round(Math.max(shortestBand / rowTime, Math.min(even, longestBand / rowTime)) / rowUnit));
    const bands = [];
    for (let from = 0; from < outer.height;) {
      const next = from + units * rowUnit, to = next + rowUnit > outer.height ? outer.height : next;
      const visible = intersect({ ...outer, y: outer.y + from, height: to - from }, rect);
      if (visible) bands.push({ part, number, rows: [from, to], corner: { x: outer.x, y: outer.y + from }, rect: visible });
      from = to;
    }
    return bands;
  }

  // Parts that have left the canvas do not count any more.
  function put({ part, rows: [from, to], corner, rect }, pixels) {
    const image = new ImageData(new Uint8ClampedArray(pixels), part.width, to - from);
    context.putImageData(image, corner.x, corner.y, rect.x - corner.x, rect.y - corner.y, rect.width, rect.height);
  }

  function submit(band, pass, rank, middle) {
    const { part, rows, rect: { x, y, width, height } } = band;
    const task = { band, pass };
    task.handle = pool.run({
      job: { ...describe(request, part, sizes), pass, rows, picture: band.number },
      rank: pass === 2 ? rank + 2 : rank, background, home: pass === 2 ? band.lane : undefined,
      order: Math.hypot(x + width / 2 - middle.x, y + height / 2 - middle.y),
      onPixels(pixels, { time, lane }) {
        try {
          put(band, pixels);
        } catch (error) {
          onError(picture, error);
          return;
        }
        tasks.delete(task);
        learnCost(request.name, pass, part.width * (rows[1] - rows[0]), time);
        const { rect } = band;
        known.add(rect);
        if (pass === 2) {
          refined.add(rect);
        } else {
          picture.fresh.push({ rect, born: undefined });
          if (pass === 1) rough.add(Object.assign(band, { lane }));
        }
        onChange(picture);
      },
      onError: (error) => onError(picture, error),
    });
    tasks.add(task);
  }

  function drop(task) {
    task.handle.cancel();
    tasks.delete(task);
    if (task.pass === 2) rough.add(task.band);
  }

  const picture = {
    request, frame, canvas, purpose, whole, grain: 0, grid: true, full: firstPass === 1,
    // Parts that have just arrived, and since when they are on display.
    fresh: [],
    get working() {
      return tasks.size > 0;
    },
    get tasks() {
      return tasks.size;
    },
    get known() {
      return known.rects;
    },
    covers: (rect) => known.covers(rect),
    has: (x, y) => known.has(x, y),
    isFine: (rect) => refined.covers(rect),
    // How much of the work on an area is done, from 0 to 1.
    share(area) {
      const all = area.width * area.height, first = costOf(request.name, 1), second = costOf(request.name, 2);
      return 1 - (areaOf(known.missing(area)) * first + areaOf(refined.missing(area)) * second) / (all * (first + second));
    },
    // ms of one worker that the pixels still take which are not there at all.
    timeLeft: (area) => costOf(request.name, 1) * areaOf(known.missing(area)),
    // Computes the missing pixels of an area with one sample each, from the middle to the edges, and
    // antialiases them then if they are to be `fine`. Other work on the picture stops.
    // `broad` is for areas that move on: whole squares are computed then.
    want(rect, { fine = false, rank = 1, broad = false } = {}) {
      const middle = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const area = broad ? intersect(widen(rect), whole) : rect;
      for (const task of tasks) if (!intersect(task.band.rect, area) || (task.pass === 2 && !fine)) drop(task);
      const inWork = () => [...tasks].map(({ band }) => band.rect);
      for (const rect of subtract(known.missing(area), inWork())) {
        for (const band of layOut(rect)) submit(band, firstPass, rank, middle);
      }
      if (!fine) return;
      const coarse = subtract(refined.missing(area), inWork());
      if (!coarse.length) return;
      const ready = [...rough].filter(({ rect }) => covers(coarse, rect));
      for (const band of ready) {
        rough.delete(band);
        submit(band, 2, rank, middle);
      }
      if ([...tasks].some(({ pass }) => pass < 2)) return;
      rough.clear();
      for (const rect of subtract(coarse, ready.map(({ rect }) => rect))) for (const band of layOut(rect)) submit(band, 2, rank, middle);
    },
    // Takes over the pixels of another picture on the same grid.
    adopt(other) {
      const place = alignFrame(other.frame, picture.frame);
      if (!place) return;
      context.drawImage(other.canvas, place.x, place.y);
      other.copyTo((rect, isFine) => {
        const own = intersect(move(rect, place), whole);
        if (own) (isFine ? refined : known).add(own);
      });
    },
    // Lets the canvas show another part of the grid. What is on both stays, and so does the
    // work on it.
    moveTo(area) {
      const by = { x: -area.x, y: -area.y }, last = { canvas, known, refined };
      ({ canvas, context } = createSurface(area.width, area.height));
      whole = { x: 0, y: 0, width: area.width, height: area.height };
      context.drawImage(last.canvas, by.x, by.y);
      release(last.canvas);
      Object.assign(picture, { canvas, whole, frame: cutFrame(picture.frame, area) });
      const moved = ({ rects }) => createRegion(rects.map((rect) => intersect(move(rect, by), whole)).filter(Boolean));
      known = moved(known);
      refined = moved(refined);
      picture.fresh = picture.fresh.map((part) => ({ ...part, rect: intersect(move(part.rect, by), whole) })).filter(({ rect }) => rect);
      const isInside = (band) => {
        band.corner = move(band.corner, by);
        band.rect = intersect(move(band.rect, by), whole);
        return Boolean(band.rect);
      };
      for (const task of [...tasks]) {
        if (isInside(task.band)) continue;
        task.handle.cancel();
        tasks.delete(task);
      }
      for (const band of rough) if (!isInside(band)) rough.delete(band);
    },
    copyTo(add) {
      for (const rect of known.rects) add(rect, false);
      for (const rect of refined.rects) add(rect, true);
    },
    stop() {
      for (const task of [...tasks]) drop(task);
    },
    release() {
      picture.stop();
      release(canvas);
    },
  };
  return picture;
}
