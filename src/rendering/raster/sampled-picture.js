import { costOf, isKnown, learnCost } from './pace.js';
import { createSurface, describe, nextNumber, release } from './pictures.js';

// The share of the samples in the version with this number, unless the renderer tells it: the
// first one shows few of them, and each of the others about twice as many as the one before.
const shareOf = (version) => 0.016 * 2.2 ** version;
// How much coarser a picture looks for its noise, when only a share of its samples is there.
const grainOf = (share) => Math.min(3, 0.35 * (1 / Math.sqrt(Math.max(0.001, share)) - 1));
// The same for the few samples of a preview.
export const previewGrain = grainOf(0.03);

// A picture that one job, or several that share the samples, computes as a whole, in better and
// better versions.
export function createSampledPicture({
  pool, request, frame, sizes, purpose, pass = 1, kind, rank = 1, background = false, onChange, onError, onMeasures,
}) {
  const { name } = request, { width, height } = frame;
  const whole = { x: 0, y: 0, width, height };
  const started = performance.now();
  // Every part keeps sums for all pixels, which adds up for large pictures.
  const parts = kind === 'samples' && pass ? Math.max(1, Math.min(8, Math.floor(24e6 / (width * height)))) : 1;
  // How long the whole picture takes; until that is known, as long as most made of samples.
  const expected = isKnown(name, 'all') ? costOf(name, 'all') * width * height : kind === 'samples' ? 2600 : 1500;
  let spare;
  let finished = false, working = true, versions = 0;

  function show(pixels) {
    const next = spare ?? createSurface(width, height);
    spare = undefined;
    next.context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
    if (picture.surface) {
      // The last version stays below the new one while that fades in.
      if (picture.older) spare = picture.older;
      picture.older = picture.surface;
    }
    picture.surface = next;
    picture.canvas = next.canvas;
    picture.changed = undefined;
  }

  const task = pool.run({
    job: { ...describe(request, frame, sizes), pass, picture: nextNumber() },
    parts, rank, background, long: pass > 0, pinned: kind === 'whole' && !background ? name : undefined,
    onPixels(pixels, { final, share, time }) {
      const elapsed = performance.now() - started;
      if (!picture.canvas) learnCost(name, pass, width * height, time ?? elapsed);
      if (final && pass) learnCost(name, 'all', width * height, elapsed);
      try {
        show(pixels);
      } catch (error) {
        onError(picture, error);
        return;
      }
      finished = Boolean(final);
      working = !final;
      picture.done = final ? 1 : share ?? Math.min(0.95, elapsed / expected);
      picture.grain = pass ? grainOf(final ? 1 : share ?? Math.min(picture.done, shareOf(versions++))) : kind === 'samples' ? previewGrain : 0;
      onChange(picture);
    },
    onMeasures: (measures) => onMeasures?.(picture, measures),
    onError(error) {
      working = false;
      onError(picture, error);
    },
  });

  const picture = {
    request, frame, purpose, whole, grain: 3, full: pass === 1, canvas: undefined, started,
    done: 0, older: undefined,
    get working() {
      return working;
    },
    covers: () => Boolean(picture.canvas),
    has: (x, y) => Boolean(picture.canvas) && x >= 0 && y >= 0 && x < width && y < height,
    isFine: () => finished,
    share: () => finished ? 1 : Math.max(picture.done, Math.min(0.95, (performance.now() - started) / expected)),
    timeLeft: () => picture.canvas ? 0 : costOf(name, pass) * width * height,
    forgetOlder() {
      release(picture.older?.canvas);
      release(spare?.canvas);
      picture.older = spare = undefined;
    },
    stop() {
      if (!working) return;
      working = false;
      task.cancel();
    },
    release() {
      picture.stop();
      picture.forgetOlder();
      release(picture.canvas);
    },
  };
  return picture;
}
