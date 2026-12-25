import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams, initialClassicView } from '../src/diagrams/diagram-catalog.js';
import { screenOfPoint, viewAt, zoomLevel } from '../src/view/camera.js';
import { createNavigator } from '../src/view/navigator.js';

function setup(name = 'mandelbrot', options = {}) {
  const ended = [];
  const navigator = createNavigator({ speed: () => 1, onEnd: (kind) => ended.push(kind), ...options });
  navigator.setAspect(1.6);
  navigator.show(name, { ...initialClassicView(name), level: 0n, phase: 0 });
  let now = 1000;
  return {
    navigator, ended,
    run(ms, step = 16) {
      for (let time = 0; time < ms; time += step) navigator.advance(now += step);
    },
  };
}
const near = (actual, expected, tolerance) => assert(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);

test('a smooth zoom answers at once and adds up over several requests', () => {
  const { navigator, run, ended } = setup();
  navigator.zoomSmoothly(1, 0.2, 0.1);
  assert(zoomLevel(navigator.view) > 0.1);
  run(48);
  navigator.zoomSmoothly(1, 0.2, 0.1);
  run(400);
  near(zoomLevel(navigator.view), 2, 1e-9);
  assert.equal(navigator.motion, undefined);
  assert.deepEqual(ended, ['zoom']);
});

test('the wheel is answered at once and followed within a few frames', () => {
  const { navigator, run } = setup();
  const start = navigator.view, point = screenOfPoint(start, navigator.camera, start);
  navigator.zoomToward(0.3, 0.25, -0.1);
  assert(zoomLevel(navigator.view) > 0.08, 'the first step comes with the event');
  navigator.zoomToward(0.3, 0.25, -0.1);
  run(400);
  near(zoomLevel(navigator.view), 0.6, 0.002);
  assert.equal(navigator.motion, undefined);
  // The point under the pointer has stayed there: the start has moved away from it.
  const [x, y] = screenOfPoint(start, navigator.camera, navigator.view);
  near((x - 0.25) / (point[0] - 0.25), 2 ** 0.6, 0.003);
  near((y + 0.1) / (point[1] + 0.1), 2 ** 0.6, 0.003);
});

test('steps of different kinds in quick succession all count', () => {
  const alone = setup();
  alone.navigator.slide(-0.12, 0);
  alone.run(600);
  for (const [first, second] of [['zoomSmoothly', 'slide'], ['zoomToward', 'slide'], ['zoomSmoothly', 'zoomToward']]) {
    for (const [one, other] of [[first, second], [second, first]]) {
      const { navigator, run } = setup();
      const start = zoomLevel(navigator.view), levels = [one, other].filter((kind) => kind !== 'slide').length * 0.5;
      for (const kind of [one, other]) {
        if (kind === 'slide') navigator.slide(-0.12, 0);
        else navigator[kind](0.5, 0, 0);
        run(16);
      }
      run(800);
      near(zoomLevel(navigator.view), start + levels, 0.003);
      // The step covers a share of the screen, so it is shorter in the world after a zoom.
      if (one === 'slide') {
        const [x] = screenOfPoint(alone.navigator.view, navigator.camera, navigator.view);
        near(x, 0, 0.003);
      }
    }
  }
});

test('a flick of the ruler goes on zooming and slows down', () => {
  const { navigator, run, ended } = setup();
  navigator.spin(0.01);
  run(300);
  const early = zoomLevel(navigator.view);
  run(4000);
  const late = zoomLevel(navigator.view);
  assert(early > 1.5 && late > early);
  near(late, 0.01 * 420, 0.2);
  assert.deepEqual(ended, ['spin']);
  navigator.spin(0.0001);
  assert.equal(navigator.motion, undefined, 'a slow release does not go on');
});

test('a solid is turned by drags, glides and the automatic motion, and its view stays', () => {
  let turned = [0, 0];
  const { navigator, run, ended } = setup('menger', { turn: (x, y) => { turned = [turned[0] + x, turned[1] + y]; } });
  const start = navigator.view;
  navigator.pan(0.1, -0.2);
  assert.deepEqual(turned, [0.1, -0.2]);
  navigator.glide(0.001, 0);
  run(4000);
  near(turned[0], 0.1 + 0.32, 0.05);
  turned = [0, 0];
  navigator.startAuto(diagrams.menger.focus);
  run(10000);
  near(turned[0], 1.1, 0.05);
  assert.equal(navigator.motion, 'auto');
  assert.equal(navigator.view, start);
  assert.deepEqual(ended, ['glide']);
});

test('a tour can take a least time and tells how far it is', () => {
  const { navigator, run } = setup('menger', { turn() {} });
  const shares = [];
  navigator.visit({ x: 0n, y: 0n, level: 0n, zoom: 0 }, { least: 800, onWay: (share) => shares.push(share) });
  run(400);
  near(shares.at(-1), 0.5, 0.05);
  near(navigator.progress, 0.5, 0.05);
  run(500);
  assert.equal(shares.at(-1), 1);
  assert.deepEqual(shares, [...shares].sort((a, b) => a - b));
  assert.equal(navigator.motion, undefined);
});

test('held arrow keys move smoothly, and a held button zooms until it is let go', () => {
  const { navigator, run, ended } = setup();
  const start = navigator.view;
  for (let key = 0; key < 5; key++) {
    navigator.slide(0.09, 0);
    run(32);
  }
  run(600);
  near(screenOfPoint(start, navigator.camera, navigator.view)[0], -0.45, 0.002);
  assert.deepEqual(ended, ['slide']);
  navigator.cruise(0.002);
  run(1000);
  near(zoomLevel(navigator.view), 2, 0.05);
  navigator.stop();
  assert.equal(navigator.motion, undefined);
  navigator.cruise(-0.01);
  run(3000);
  assert.equal(navigator.motion, undefined, 'it ends at the limit');
  assert.equal(navigator.view.level, navigator.camera.minLevel);
});

test('a tour can wait before it sets off and keep to a longest time', () => {
  const { navigator, run } = setup();
  const start = navigator.view, target = { x: navigator.camera.toFixed(-0.7), y: 0n, level: 0n, zoom: 8 };
  navigator.visit(target, { delay: 500, most: 700 });
  run(400);
  assert(navigator.waiting && navigator.moving);
  assert.deepEqual(navigator.view, start);
  run(900);
  assert.equal(navigator.motion, undefined);
  near(zoomLevel(navigator.view), 8, 1e-9);
});

test('a glide goes on in the direction of the drag and comes to rest', () => {
  const { navigator, run, ended } = setup();
  const start = navigator.view;
  navigator.glide(0.001, -0.0005);
  run(100);
  const early = screenOfPoint(start, navigator.camera, navigator.view);
  run(4000);
  const [x, y] = screenOfPoint(start, navigator.camera, navigator.view);
  assert(early[0] < 0 && x < early[0]);
  near(x, -0.32, 0.05);
  near(y / x, -0.5, 1e-6);
  assert.deepEqual(ended, ['glide']);
  navigator.glide(0.00001, 0);
  assert.equal(navigator.motion, undefined);
});

test('the automatic zoom heads for the focus and brings it to the center', () => {
  const { navigator, run } = setup();
  const { focus } = diagrams.mandelbrot;
  const point = { x: focus[0], y: focus[1], level: 0n };
  const [x0, y0] = screenOfPoint(point, navigator.camera, navigator.view);
  navigator.startAuto(focus);
  run(10000);
  near(zoomLevel(navigator.view), 10, 0.1);
  const [x, y] = screenOfPoint(point, navigator.camera, navigator.view);
  assert(Math.hypot(x, y) < 0.01 * Math.hypot(x0, y0));
  run(500000, 100);
  assert(zoomLevel(navigator.view) > 500);
  const [deepX, deepY] = screenOfPoint(point, navigator.camera, navigator.view);
  assert(Math.hypot(deepX, deepY) < 1e-9);
});

test('without a focus the automatic zoom follows the detail in sight', () => {
  let looks = 0;
  const { navigator, run } = setup('mandelbrot', {
    findDetail() {
      looks++;
      return [0.2, -0.1];
    },
  });
  navigator.show('mandelbrot', viewAt(-0.7, 0.2, 4, navigator.camera));
  const start = navigator.view;
  navigator.startAuto();
  run(2000);
  assert(looks >= 4 && looks <= 7, `${looks} looks in 2 s`);
  const [x, y] = screenOfPoint(start, navigator.camera, navigator.view);
  assert(x < -0.1 && y > 0.05, 'the camera moves toward the detail');
});

test('the automatic zoom ends at the limit of the exhibit', () => {
  const { navigator, run, ended } = setup('dragon');
  navigator.startAuto(diagrams.dragon.focus);
  run(Number(diagrams.dragon.maxLevel) * 1000 + 500);
  assert.equal(navigator.view.level, diagrams.dragon.maxLevel);
  assert.deepEqual(ended, ['auto']);
});

test('a tour can be paused, and input ends it', () => {
  const { navigator, run, ended } = setup();
  const target = { ...viewAt(-0.75, 0.1, 6, navigator.camera), zoom: 6 };
  navigator.visit(target, { index: 1 });
  run(500);
  assert.equal(navigator.motion, 'tour');
  assert.equal(navigator.destination, 1);
  navigator.setPaused(true);
  const { view } = navigator;
  run(500);
  assert.equal(navigator.view, view);
  assert.equal(navigator.moving, false);
  navigator.setPaused(false);
  run(100);
  assert.notEqual(navigator.view, view);
  navigator.pan(0.1, 0);
  assert.equal(navigator.motion, undefined);
  assert.deepEqual(ended, []);
  navigator.visit(target, { index: 0 });
  run(9000);
  assert.deepEqual(navigator.view, { x: target.x, y: target.y, level: 6n, phase: 0 });
  assert.deepEqual(ended, ['tour']);
});

test('ahead tells the very view in which a motion ends', () => {
  const starts = {
    wheel: (navigator) => navigator.zoomToward(1.3, 0.2, -0.1),
    slide: (navigator) => navigator.slide(0.2, 0.1),
    spin: (navigator) => navigator.spin(0.008, 0.3, 0.1),
    glide: (navigator) => navigator.glide(0.0012, -0.0004),
  };
  for (const [kind, start] of Object.entries(starts)) {
    const { navigator, run } = setup();
    start(navigator);
    assert.equal(navigator.motion, kind);
    run(50);
    const end = navigator.ahead(10000);
    run(6000);
    assert.equal(navigator.motion, undefined, kind);
    near(zoomLevel(navigator.view), zoomLevel(end), 1e-6);
    // Within a thousandth of a pixel of a picture 1000 pixels high.
    near(Math.hypot(...screenOfPoint(end, navigator.camera, navigator.view)), 0, 1e-6);
  }
});

test('ahead tells where a motion leads and is empty at rest', () => {
  const { navigator, run } = setup();
  assert.equal(navigator.ahead(100), undefined);
  navigator.startAuto(diagrams.mandelbrot.focus);
  run(100);
  const expected = navigator.ahead(800);
  run(800);
  near(zoomLevel(navigator.view), zoomLevel(expected), 1e-9);
  near(...[screenOfPoint(expected, navigator.camera, navigator.view)[0], 0], 1e-6);
});

test('with reduced motion, moves end at once', () => {
  const { navigator, run } = setup('mandelbrot', { reducedMotion: () => true });
  navigator.zoomSmoothly(2);
  assert.equal(zoomLevel(navigator.view), 2);
  navigator.glide(1, 1);
  assert.equal(navigator.motion, undefined);
  const target = { ...viewAt(-0.75, 0.1, 6, navigator.camera), zoom: 6 };
  navigator.visit(target);
  run(16);
  assert.equal(zoomLevel(navigator.view), 6);
});
