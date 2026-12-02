import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curvePlaybackModes, diagrams } from '../src/diagrams/diagram-catalog.js';
import { drawExhibitPath, getExhibitPath } from '../src/diagrams/geometric-exhibits.js';
import { advanceCurvePlayback } from '../src/ui/curve-playback.js';
import { decodeSharedView } from '../src/view/shared-view.js';

const range = diagrams.gosper.options.generation;

test('curves can stop, repeat the same generation, or advance and wrap', () => {
  for (const mode of Object.keys(curvePlaybackModes)) {
    const options = { generation: 2, progress: 0.99, playback: curvePlaybackModes[mode] };
    assert.equal(advanceCurvePlayback(options, range, 80), mode !== 'once');
    assert.equal(options.progress, 1);
    assert.equal(options.generation, 2);
    if (mode === 'once') continue;
    assert(advanceCurvePlayback(options, range, 16));
    assert(options.progress > 0 && options.progress < 1);
    assert.equal(options.generation, mode === 'repeat' ? 2 : 3);
  }
  const options = { generation: range.max, progress: 1, playback: curvePlaybackModes.generations };
  assert(advanceCurvePlayback(options, range, 5000));
  assert.equal(options.generation, range.min);
  assert(options.progress < 0.03, 'Resuming a hidden tab should not skip a generation');
});

test('older curve links keep their progress and once-only playback', () => {
  const camera = '&palette=0&x=0&y=0&level=0&phase=0&progress=0.25';
  assert.deepEqual(decodeSharedView(`#view=1&diagram=gosper${camera}`, diagrams, 8).options,
    { generation: 5, progress: 0.25, playback: 0 });
  assert.deepEqual(decodeSharedView(`#view=1&diagram=dragon&generation=9${camera}`, diagrams, 8).options,
    { generation: 9, progress: 0.25, playback: 0 });
});

test('new curves have the expected segment counts and the Koch island closes', () => {
  for (const [name, count] of [['kochline', 16], ['terdragon', 9], ['arrowhead', 9], ['minkowski', 64], ['kochisland', 324]]) {
    const path = getExhibitPath(name, 2);
    assert.equal(path.length - 1, count);
    assert(path.flat().every(Number.isFinite));
    if (name === 'kochisland') assert(Math.hypot(path[0][0] - path.at(-1)[0], path[0][1] - path.at(-1)[1]) < 1e-12);
  }
});

test('the visible tip advances through a partially drawn segment', () => {
  const segments = [];
  drawExhibitPath({ beginPath() {}, moveTo() {}, lineTo: (...point) => segments.push(point), stroke() {} },
    'kochline', { generation: 1, progress: 0.125 }, (x, y) => [x, y], ['', '', ''], () => true);
  const [start, next] = getExhibitPath('kochline', 1);
  assert.deepEqual(segments, [start.map((value, axis) => value + (next[axis] - value) / 2)]);
});
