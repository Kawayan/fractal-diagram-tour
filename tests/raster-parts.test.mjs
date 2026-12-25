import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialClassicView, initialExhibitOptions } from '../src/diagrams/diagram-catalog.js';
import { rasterPalette } from '../src/rendering/classic-renderer.js';
import { palettes } from '../src/rendering/palettes.js';
import { cutFrame } from '../src/rendering/raster/frames.js';
import { renderRaster } from '../src/rendering/raster/render-raster.js';

// After a move, the new edge of an exhibit whose pixels are independent is a picture of its own.
// It must have the colors that the same place has in the picture of the whole view.
const width = 150, height = 120;
const strips = { right: { x: 118, y: 0, width: 32, height }, top: { x: 0, y: 0, width, height: 32 }, 'lower left': { x: 0, y: 70, width: 70, height: 50 } };

const exhibits = Object.entries(diagrams).filter(([, { raster }]) => raster === 'pixels');
if (!exhibits.length) test('the parts of a picture have the colors of the whole', { skip: 'no exhibit is drawn in parts' }, () => {});

for (const [name, { span }] of exhibits) {
  test(`the parts of ${name} have the colors of the whole`, async () => {
    const view = initialClassicView(name), frame = { view, scale: span * 2 ** -view.phase, width, height };
    let picture = 0;
    const draw = async (part) => new Uint8Array(await renderRaster({
      name, options: initialExhibitOptions(name), palette: rasterPalette(palettes[0]), ...part,
      viewHeight: height, dot: 1, pass: 2, rows: [0, part.height], picture: ++picture,
    }, () => true));
    const whole = await draw(frame);
    for (const [place, rect] of Object.entries(strips)) {
      const outer = { x: rect.x - 1, y: rect.y - 1, width: rect.width + 2, height: rect.height + 2 };
      const part = await draw(cutFrame(frame, outer));
      let offset = 0;
      for (let row = 0; row < rect.height; row++) {
        for (let column = 0; column < rect.width; column++) {
          const inPart = 4 * ((row + 1) * outer.width + column + 1), inWhole = 4 * ((rect.y + row) * width + rect.x + column);
          for (let channel = 0; channel < 3; channel++) offset += part[inPart + channel] - whole[inWhole + channel];
        }
      }
      offset /= 3 * rect.width * rect.height;
      assert(Math.abs(offset) < 1, `${place}: ${offset.toFixed(1)} of 255 levels brighter`);
    }
  });
}

// While the picture of a view is on its way, one of a wider view at a lower resolution stands
// in for it. Its glow must be as bright, or its edges would show.
test('a cluster is as bright in a smaller picture of the same view', async () => {
  const view = initialClassicView('dla'), { span } = diagrams.dla;
  const lightAt = async (share) => {
    const width = 960 * share, height = 600 * share;
    const pixels = new Uint8Array(await renderRaster({
      name: 'dla', options: initialExhibitOptions('dla'), palette: rasterPalette(palettes[7]), view, scale: span * 2 ** -view.phase,
      width, height, viewHeight: height, dot: share, pass: 1, picture: 1000 * share,
    }, () => true));
    let light = 0;
    for (let at = 0; at < pixels.length; at++) if (at % 4 < 3) light += (pixels[at] / 255) ** 2.2;
    return light / (width * height);
  };
  const whole = await lightAt(1);
  for (const share of [1 / 2, 1 / 4]) {
    const part = await lightAt(share);
    assert(Math.abs(part / whole - 1) < 0.2, `At ${share} of the resolution the light is ${(part / whole).toFixed(2)} times as strong`);
  }
});
