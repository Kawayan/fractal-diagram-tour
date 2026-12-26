import { planTour } from './camera-motion.js';
import { cameraOf, panView, screenOfPoint, viewOfPoint, zoomLevel, zoomView } from './camera.js';
import { diagrams } from '../diagrams/diagram-catalog.js';

const easeOut = (time) => 1 - (1 - Math.min(1, time)) ** 3;
const easeInOut = (time) => time * time * (3 - 2 * time);
// The time constants, in ms, in which motions lose most of their speed.
const approachTime = 50; // toward the zoom that the wheel asks for
const glideTime = 320; // after a drag
const spinTime = 420; // after a flick of the ruler or a pinch
const slowestGlide = 0.00004; // heights of the screen per ms; slower motions soon stop
const slowestSpin = 0.00006; // levels per ms
const fastestSpin = 0.02;
const turntableSpeed = 0.00011; // heights of the screen per ms, as a drag would turn a solid
const detailInterval = 400; // ms between two looks at where the detail is
const firstStep = 16; // ms; a motion is one frame old when it is first drawn
const longestStep = 100; // ms; a tab that was hidden goes on where it stopped

// A motion that loses speed, as in water and with a little friction on top, so that it comes
// to a definite end. `speed` and `friction` are in the same unit, `constant` in ms.
const coastTime = (speed, friction, constant) => constant * Math.log1p(speed / friction);
function coast(speed, friction, constant, ms) {
  const time = Math.min(ms, coastTime(speed, friction, constant)), left = Math.exp(-time / constant);
  return {
    // How far it gets as a multiple of the speed, and the share of the speed that is left.
    reach: speed ? ((speed + friction) * constant * (1 - left) - friction * time) / speed : 0,
    left: speed ? Math.max(0, (speed + friction) * left - friction) / speed : 0,
    done: time < ms || !speed,
  };
}
const spinOn = (pace, ms) => coast(Math.abs(pace), slowestSpin, spinTime, ms);
const glideOn = (x, y, ms) => coast(Math.hypot(x, y), slowestGlide, glideTime, ms);

// Moves the camera of the exhibit on show, directly for input, or by one motion at a time:
//   zoom   an eased zoom around a point of the screen
//   wheel  a zoom that follows the wheel within a few frames
//   slide  a move that follows the arrow keys in the same way
//   cruise a steady zoom while a button is held
//   spin   the zoom that a flick of the ruler or of two fingers starts
//   glide  what a drag does after the release
//   tour   the way to a highlight
//   auto   the automatic zoom, toward the exhibit's focus or whatever detail is in sight;
//          a solid turns instead
//
//   speed()          of the automatic motion, in levels per second
//   turn(x, y)       turns a solid as a drag over that part of the screen does
//   findDetail()     the place of the screen with the most detail near the center, as [x, y]
//                    in heights of the screen, or nothing
//   onEnd(kind)      a motion has come to its end by itself
//   reducedMotion()  whether to go to places at once
export function createNavigator({ speed, turn, findDetail, onEnd, reducedMotion = () => false }) {
  let name;
  let aspect = 1;
  let camera;
  let view;
  let motion;
  let lastTime;
  const solid = () => Boolean(diagrams[name].solid);

  // The view that each motion leads to `ms` from now.
  const courses = {
    zoom: ({ from, levels, x, y, elapsed, duration }, ms) => zoomView(from, camera, levels * easeOut((elapsed + ms) / duration), x, y),
    wheel: ({ rest, x, y }, ms) => zoomView(view, camera, rest * (1 - Math.exp(-ms / approachTime)), x, y),
    slide: ({ x, y }, ms) => solid() ? view : panView(view, camera, x * (1 - Math.exp(-ms / approachTime)), y * (1 - Math.exp(-ms / approachTime))),
    cruise: ({ pace }, ms) => zoomView(view, camera, pace * ms),
    spin: ({ pace, x, y }, ms) => zoomView(view, camera, pace * spinOn(pace, ms).reach, x, y),
    glide({ x, y }, ms) {
      const { reach } = glideOn(x, y, ms);
      return solid() ? view : panView(view, camera, x * reach, y * reach);
    },
    tour: ({ plan, duration, elapsed }, ms) => plan.viewAt(duration ? Math.max(0, elapsed + ms) * plan.duration / duration : 0),
    auto: ({ target }, ms) => {
      if (solid()) return view;
      const next = zoomView(view, camera, speed() * ms / 1000);
      if (!target) return next;
      // The target drifts to the center of the screen within a few levels.
      const [x, y] = screenOfPoint(target, camera, view);
      const rest = 2 ** (0.8 * (zoomLevel(view) - zoomLevel(next)));
      return viewOfPoint(target, camera, next, x * rest, y * rest);
    },
  };

  // What else happens on a step, and whether the motion is over after it.
  const steps = {
    zoom: (motion) => motion.elapsed >= motion.duration,
    wheel(motion, ms) {
      motion.rest *= Math.exp(-ms / approachTime);
      return Math.abs(motion.rest) < 0.002;
    },
    slide(motion, ms) {
      const rest = Math.exp(-ms / approachTime);
      if (solid()) turn(motion.x * (1 - rest), motion.y * (1 - rest));
      motion.x *= rest;
      motion.y *= rest;
      return Math.hypot(motion.x, motion.y) < 0.0005;
    },
    cruise: (motion, ms, next) => zoomLevel(next) === zoomLevel(view),
    spin(motion, ms) {
      const { left, done } = spinOn(motion.pace, ms);
      motion.pace *= left;
      return done;
    },
    glide(motion, ms) {
      const { reach, left, done } = glideOn(motion.x, motion.y, ms);
      if (solid()) turn(motion.x * reach, motion.y * reach);
      motion.x *= left;
      motion.y *= left;
      return done;
    },
    tour(motion) {
      const done = motion.elapsed >= motion.duration;
      motion.onWay?.(done ? 1 : easeInOut(Math.max(0, motion.elapsed) / motion.duration));
      return done;
    },
    auto(motion, ms, next) {
      if (solid()) {
        turn(turntableSpeed * speed() * ms, 0);
        return false;
      }
      if (motion.elapsed >= motion.nextLook) {
        motion.nextLook = motion.elapsed + detailInterval;
        const place = findDetail?.();
        if (place && motion.focused) {
          // A focus is given up once it is in the middle and all detail stays away from it.
          const astray = Math.hypot(...screenOfPoint(motion.target, camera, next)) < 0.02 && Math.hypot(...place) > 0.3;
          motion.astray = astray ? motion.astray + 1 : 0;
          motion.focused = motion.astray < 3;
        }
        if (place && !motion.focused) motion.target = panView(next, camera, ...place);
      }
      return zoomLevel(next) <= zoomLevel(view);
    },
  };

  // What is left of a step of another kind comes at once, so that keys pressed together all count.
  function finishStep(kind) {
    if (!motion || motion.kind === kind || !['zoom', 'wheel', 'slide'].includes(motion.kind)) return;
    if (motion.kind === 'slide' && solid()) turn(motion.x, motion.y);
    else view = courses[motion.kind](motion, Infinity);
  }

  function begin(next) {
    motion = { elapsed: 0, ...next };
    lastTime = undefined;
  }

  function step(ms) {
    const current = motion, next = courses[current.kind](current, ms);
    current.elapsed += ms;
    const done = steps[current.kind](current, ms, next);
    view = next;
    // The last bit at once: the picture of the end, which ahead() has told, is on its way.
    if (done && ['wheel', 'slide'].includes(current.kind)) view = courses[current.kind](current, Infinity);
    if (!done) return;
    motion = undefined;
    onEnd?.(current.kind);
  }

  const navigator = {
    get view() { return view; },
    get camera() { return camera; },
    // The kind of the present motion, if any.
    get motion() { return motion?.kind; },
    get paused() { return Boolean(motion?.paused); },
    get moving() { return Boolean(motion && !motion.paused); },
    // Whether a tour has not set off yet.
    get waiting() { return motion?.elapsed < 0; },
    // Which highlight a tour leads to, and how much of the way is done.
    get destination() { return motion?.index; },
    get progress() { return motion?.duration ? Math.min(1, Math.max(0, motion.elapsed / motion.duration)) : 0; },
    show(exhibit, nextView) {
      motion = undefined;
      name = exhibit;
      camera = cameraOf(name, aspect);
      view = nextView;
    },
    setAspect(value) {
      aspect = value;
      if (name) camera = cameraOf(name, aspect);
    },
    pan(x, y) {
      motion = undefined;
      if (solid()) turn(x, y);
      else view = panView(view, camera, x, y);
    },
    zoom(levels, x, y) {
      motion = undefined;
      view = zoomView(view, camera, levels, x, y);
    },
    // Eases to a new magnification. What is left of the last such zoom is added.
    zoomSmoothly(levels, x = 0, y = 0, duration = 240) {
      const rest = motion?.kind === 'zoom' ? motion.levels * (1 - easeOut(motion.elapsed / motion.duration)) : 0;
      if (reducedMotion()) return navigator.zoom(levels + rest, x, y);
      finishStep('zoom');
      begin({ kind: 'zoom', from: view, levels: levels + rest, x, y, duration });
      // The first step answers the input at once.
      step(firstStep);
    },
    // Follows the wheel: large notches become a smooth zoom, small steps are hardly delayed.
    zoomToward(levels, x, y) {
      if (reducedMotion()) return navigator.zoom(levels, x, y);
      const rest = motion?.kind === 'wheel' ? motion.rest : 0;
      finishStep('wheel');
      begin({ kind: 'wheel', rest: rest + levels, x, y });
      step(firstStep);
    },
    // Moves by a part of the screen, as smoothly for a held arrow key.
    slide(x, y) {
      if (reducedMotion()) return navigator.pan(x, y);
      const rest = motion?.kind === 'slide' ? motion : { x: 0, y: 0 };
      finishStep('slide');
      begin({ kind: 'slide', x: rest.x + x, y: rest.y + y });
      step(firstStep);
    },
    // Zooms at a steady speed in levels per ms until stop() or the limit.
    cruise(pace) {
      begin({ kind: 'cruise', pace });
    },
    // Goes on zooming after a flick, at a speed in levels per ms.
    spin(pace, x = 0, y = 0) {
      if (reducedMotion() || Math.abs(pace) < 8 * slowestSpin) return;
      begin({ kind: 'spin', pace: Math.max(-fastestSpin, Math.min(fastestSpin, pace)), x, y });
    },
    // Goes on after a drag, at a speed in heights of the screen per ms.
    glide(x, y) {
      if (reducedMotion() || Math.hypot(x, y) < 5 * slowestGlide) return;
      begin({ kind: 'glide', x, y });
    },
    // Moves to { x, y, level, zoom }, a point and the zoom level to see it at.
    //   index    tells which highlight it is
    //   delay    ms to wait before setting off
    //   least    the shortest and
    //   most     the longest time for the way in ms
    //   onWay    is told the share of the way that is done, for what else changes on it
    visit(target, { index, delay = 0, least = 0, most = Infinity, onWay } = {}) {
      const plan = planTour(view, target, camera.height * Math.min(1, aspect), camera);
      const duration = reducedMotion() ? 0 : Math.min(most, Math.max(least, plan.duration));
      begin({ kind: 'tour', plan, index, onWay, duration, elapsed: -delay });
      if (!duration) motion.plan = { duration: 0, viewAt: () => plan.viewAt(plan.duration) };
    },
    // Zooms in until the limit, toward a focus [x, y, level] in fixed point if there is one.
    startAuto(focus) {
      begin({
        kind: 'auto', nextLook: 0, astray: 0, focused: Boolean(focus),
        target: focus && { x: focus[0], y: focus[1], level: focus[2] ?? 0n },
      });
    },
    stop() {
      motion = undefined;
    },
    setPaused(value) {
      if (!motion) return;
      motion.paused = value;
      lastTime = undefined;
    },
    // Moves on to the time `now` in ms. Returns whether anything has moved.
    advance(now) {
      if (!navigator.moving) return false;
      const ms = lastTime === undefined ? firstStep : Math.min(longestStep, Math.max(0, now - lastTime));
      lastTime = now;
      if (ms) step(ms);
      return true;
    },
    // The view expected some ms from now, while a motion leads there.
    ahead: (ms) => navigator.moving ? courses[motion.kind](motion, ms) : undefined,
  };
  return navigator;
}
