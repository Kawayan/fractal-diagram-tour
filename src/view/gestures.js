const tapTime = 300; // ms within which a second tap makes a pair
const tapReach = 24; // CSS pixels between the two taps
const stillness = 6; // CSS pixels that a tap may move
const clickStillness = 4; // the same for a click that picks a point
const memory = 40; // ms over which the speed of a drag is averaged
const releaseTime = 60; // ms after the last move in which a release still counts as a flick
const scrubPixels = 90; // CSS pixels per level of a one-finger zoom
const wheelPixels = 380; // wheel travel per level
const pinchPixels = 70; // the same for a pinch on a touchpad, which arrives as a wheel with Ctrl
const linePixels = 33; // of wheel travel; Firefox counts three lines where others have 100 pixels

const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));

// Turns the mouse, fingers, a pen and the wheel on a surface into moves of the camera:
//   drag, with a flick at the end          onPan(x, y, mouse), onGlide(x, y, mouse) per ms
//   pinch, or a tap and a vertical drag    onZoom(levels, x, y), onSpin(levels per ms, x, y)
//   wheel                                  onWheel(levels, x, y)
//   double click or tap, two-finger tap    onStep(levels, x, y)
//   click or tap                           onTap(x, y)
// Distances are in heights of the picture, to the right and up from its center. frame(x, y)
// gives { x, y, size }: the center and the height of the picture around a point of the
// window, in CSS pixels. onGrab() comes before the first move of each gesture. picking()
// tells whether a click matters, so that a shaky one must not count as a drag.
export function setupGestures(surface, { frame, picking = () => false, onGrab, onPan, onGlide, onZoom, onSpin, onWheel, onStep, onTap }) {
  const pointers = new Map();
  let size = 1;
  let started; // the first contact of the gesture: { x, y, time, moved, fingers }
  let lastTap;
  let scrubbing = false;
  let fingers = false; // whether the last contact was a finger or a pen
  let motion = { x: 0, y: 0, pace: 0, time: 0 };

  const at = (clientX, clientY) => {
    const { x, y, size } = frame(clientX, clientY);
    return [(clientX - x) / size, (y - clientY) / size];
  };

  // The middle and the spread of the fingers.
  function grip() {
    const [first, second] = pointers.values();
    if (!second) return { x: first.x, y: first.y, spread: 0 };
    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2, spread: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)) };
  }

  function remember(x, y, pace, time) {
    const elapsed = Math.max(1, time - motion.time), weight = 1 - Math.exp(-elapsed / memory);
    // After a pause the old speed no longer counts.
    const old = elapsed > releaseTime ? { x: 0, y: 0, pace: 0 } : motion;
    motion = {
      x: old.x + (x / elapsed - old.x) * weight, y: old.y + (y / elapsed - old.y) * weight,
      pace: old.pace + (pace / elapsed - old.pace) * weight, time,
    };
  }

  // Once the page itself is enlarged, a pinch on the picture has to be able to undo that.
  const pageZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
  window.visualViewport?.addEventListener('resize', () => {
    surface.style.touchAction = pageZoomed() ? 'auto' : '';
  });

  surface.addEventListener('pointerdown', (event) => {
    const { button, pointerType, ctrlKey } = event;
    if (button !== 0 || pointers.size >= 2 || (pointerType === 'touch' && pageZoomed())) return;
    // On a Mac this opens the context menu, and the release never arrives.
    if (pointerType === 'mouse' && ctrlKey) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    fingers = event.pointerType !== 'mouse';
    surface.setPointerCapture(event.pointerId);
    size = frame(event.clientX, event.clientY).size;
    if (pointers.size === 1) {
      started = { x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false, fingers: 1 };
      motion = { x: 0, y: 0, pace: 0, time: event.timeStamp };
      scrubbing = event.pointerType !== 'mouse' && Boolean(lastTap) && event.timeStamp - lastTap.time < tapTime
        && Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) < tapReach;
      onGrab();
      surface.classList.add('dragging');
    } else {
      started.fingers = 2;
      started.pinch = grip();
      scrubbing = false;
    }
  });

  surface.addEventListener('pointermove', (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    // The release of a mouse button can get lost, for example to a menu.
    if (event.pointerType === 'mouse' && !event.buttons) return release(event);
    // Until the gesture leaves the tap threshold, accumulate small changes.
    const before = !started.moved && pointers.size === 2 ? started.pinch : grip();
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const after = grip(), mouse = event.pointerType === 'mouse';
    if (!started.moved) {
      // Small movements of a finger still belong to a tap; the drag then starts from there.
      const reach = pointers.size === 2 ? Math.abs(after.spread - before.spread) + Math.hypot(after.x - before.x, after.y - before.y)
        : Math.hypot(event.clientX - (started.remaining ?? started).x, event.clientY - (started.remaining ?? started).y);
      if (reach < (mouse ? picking() ? clickStillness : 0 : stillness)) return;
      started.moved = true;
    }
    if (scrubbing) {
      const levels = (after.y - before.y) / scrubPixels;
      remember(0, 0, levels, event.timeStamp);
      onZoom(levels, ...at(started.x, started.y));
      return;
    }
    const x = (before.x - after.x) / size, y = (after.y - before.y) / size;
    const levels = after.spread && before.spread ? clamp(Math.log2(after.spread / before.spread), 4) : 0;
    remember(x, y, levels, event.timeStamp);
    if (x || y) onPan(x, y, mouse);
    if (levels) onZoom(levels, ...at(after.x, after.y));
  });

  function release(event) {
    if (!pointers.has(event.pointerId)) return;
    const { x, y } = grip();
    pointers.delete(event.pointerId);
    if (event.type === 'pointercancel') started.cancelled = true;
    if (pointers.size) {
      started.remaining = grip();
      started.midpoint = { x, y };
      return;
    }
    surface.classList.remove('dragging');
    if (started.cancelled || event.type !== 'pointerup') return;
    const { moved, fingers: contacts, time } = started, now = event.timeStamp;
    if (moved) {
      lastTap = undefined;
      if (now - motion.time > releaseTime) return;
      if (contacts === 2 || scrubbing) onSpin(motion.pace, ...at(x, y));
      else onGlide(motion.x, motion.y, event.pointerType === 'mouse');
      return;
    }
    if (now - time > tapTime && contacts === 2) return;
    const point = contacts === 2 ? at(started.midpoint.x, started.midpoint.y) : at(x, y);
    if (contacts === 2) onStep(-1, ...point);
    else if (scrubbing) onStep(1, ...point);
    else {
      // First, since a tap that opens another exhibit calls cancel().
      lastTap = { x, y, time: now };
      onTap(...point);
      return;
    }
    lastTap = undefined;
  }
  // Chrome sometimes reports a lost capture in the middle of a click, so that ends nothing.
  for (const type of ['pointerup', 'pointercancel']) surface.addEventListener(type, release);

  // A second click arrives as its own event; the taps of fingers are paired above.
  surface.addEventListener('dblclick', (event) => {
    event.preventDefault();
    if (!fingers) onStep(event.shiftKey ? -1 : 1, ...at(event.clientX, event.clientY));
  });

  surface.addEventListener('wheel', (event) => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? linePixels : event.deltaMode === 2 ? size : 1;
    const travel = -(event.deltaY || event.deltaX) * unit;
    if (!travel) return;
    onWheel(event.ctrlKey ? clamp(travel / pinchPixels, 0.5) : clamp(travel / wheelPixels, 1.4), ...at(event.clientX, event.clientY));
  }, { passive: false });

  // Safari reports a pinch on the touchpad by events of its own.
  let scale = 1;
  surface.addEventListener('gesturestart', (event) => {
    if (pageZoomed()) return;
    event.preventDefault();
    scale = 1;
    if (!pointers.size) onGrab();
  });
  surface.addEventListener('gesturechange', (event) => {
    if (pageZoomed()) return;
    event.preventDefault();
    if (pointers.size) return;
    onZoom(Math.log2(event.scale / scale), ...at(event.clientX, event.clientY));
    scale = event.scale;
  });
  surface.addEventListener('gestureend', (event) => {
    if (!pageZoomed()) event.preventDefault();
  });

  return {
    // Lets go of the picture, for example when another exhibit takes its place.
    cancel() {
      for (const id of [...pointers.keys()]) if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
      pointers.clear();
      lastTap = undefined;
      surface.classList.remove('dragging');
    },
  };
}
