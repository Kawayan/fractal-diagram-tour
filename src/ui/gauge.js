import { levelsPerDecade, magnification, magnificationParts, rulerName, sizeComparison } from './magnitude.js';

const decade = 44; // CSS pixels for a factor of ten
const period = 4 * decade; // from one named mark to the next
const levelsPerPixel = levelsPerDecade / decade;
const speakTime = 200; // ms without a change until a screen reader is told the magnification

// The marks of a slide rule: within a factor of ten they stand at the logarithms of 2 to 9.
function tickPath(length) {
  let path = '';
  for (let start = 0; start < length + period; start += decade) {
    const long = start % period === 0 ? 26 : 18;
    path += `M0 ${start}H${long}`;
    for (let digit = 2; digit < 10; digit++) {
      path += `M0 ${(start + decade * (1 - Math.log10(digit))).toFixed(2)}H${digit === 5 ? 11 : 7}`;
    }
  }
  return path;
}

// The ruler that measures the magnification. It moves past a fixed needle, and can be
// dragged and flung to zoom. It stands beside the picture or lies below it, whichever way
// the style sheet lays it out. The opening view of an exhibit is at one time its size;
// a cluster that grows keeps the scale of its first size, and only the mark of the view moves.
//   onGrab()          a finger or the mouse holds the ruler
//   onScrub(levels)   the ruler was dragged
//   onFling(speed)    it was let go at a speed in levels per ms
//   onStep(levels)    a step by keyboard or by the wheel
//   onHome()          back to the first view
export function setupGauge(root, flag, { onGrab, onScrub, onFling, onStep, onHome }) {
  const tape = root.querySelector('#tape');
  const ticks = tape.querySelector('.ticks');
  const marks = tape.querySelector('.marks');
  const [number, unit] = root.querySelector('#zoom').children;
  let length = 0; // of the ruler on the screen
  let upright = true;
  let start = 0; // the zoom level of the opening view
  let zoom = 0; // levels from there
  let range = {};
  let places = [];
  let home; // the mark of the opening view, one of the places
  let names = [];
  let flagTimer = 0;
  let speakTimer = 0;

  function layOut() {
    const { clientWidth, clientHeight } = tape;
    upright = clientHeight > clientWidth;
    length = upright ? clientHeight : clientWidth;
    if (!length) return;
    tape.setAttribute('aria-orientation', upright ? 'vertical' : 'horizontal');
    const size = length + 2 * period;
    ticks.innerHTML = upright
      ? `<svg width="26" height="${size}" viewBox="0 0 26 ${size}"><path d="${tickPath(length + period)}"/></svg>`
      : `<svg width="${size}" height="20" viewBox="0 0 ${size} 20"><path transform="matrix(0 .77 -1 0 ${size} 0)" d="${tickPath(length + period)}"/></svg>`;
    for (const { element } of names) element.remove();
    names = Array.from({ length: Math.ceil(length / period) + 2 }, () => {
      const element = document.createElement('span');
      marks.append(element);
      return { element, text: '' };
    });
    place();
  }

  // Pixels from the needle to a zoom level, toward larger magnifications: up or to the right.
  const distance = (level) => (level - zoom) / levelsPerPixel;
  const shiftOf = (pixels) => upright ? `translateY(${(length / 2 - pixels).toFixed(2)}px)` : `translateX(${(length / 2 + pixels).toFixed(2)}px)`;

  function place() {
    if (!length || Number.isNaN(zoom)) return;
    // The drawn ruler repeats with every named mark, so it only ever moves within one period.
    const target = upright ? length / 2 + zoom / levelsPerPixel : -length / 2 - 2 * period - zoom / levelsPerPixel;
    const travel = (target % period + period) % period - period;
    ticks.firstChild.style.transform = `translate${upright ? 'Y' : 'X'}(${travel.toFixed(2)}px)`;
    const nearest = Math.round(zoom / levelsPerDecade / 4);
    const first = nearest - (names.length - 1 >> 1);
    names.forEach((name, index) => {
      const power = 4 * (first + index), pixels = distance(power * levelsPerDecade);
      const inside = power * levelsPerDecade >= (range.min ?? -Infinity) - 0.01 && power * levelsPerDecade <= (range.max ?? Infinity) + 0.01;
      const text = inside ? rulerName(power) : '';
      if (name.text !== text) name.element.textContent = name.text = text;
      name.element.style.transform = `${shiftOf(pixels)} ${upright ? 'translateY(-10px)' : ''}`;
      // The reading, which has its second line below the needle, takes the place of a name.
      const room = upright ? (pixels < 0 ? 40 : 24) : 58;
      name.element.style.opacity = String(Math.max(0, Math.min(1, (Math.abs(pixels) - room) / 14)));
    });
    for (const { element, level } of places) element.style.transform = shiftOf(distance(level));
    // The ruler ends where the exhibit does.
    const end = (level) => Math.max(0, Math.min(length, length / 2 + distance(level)));
    const from = range.min === undefined ? 0 : end(range.min), to = range.max === undefined ? length : end(range.max);
    ticks.style.clipPath = upright ? `inset(${(length - to).toFixed(1)}px 0 ${from.toFixed(1)}px)` : `inset(0 ${(length - to).toFixed(1)}px 0 ${from.toFixed(1)}px)`;
  }

  function speak() {
    tape.setAttribute('aria-valuenow', zoom.toFixed(2));
    tape.setAttribute('aria-valuetext', magnification(zoom));
  }

  function step(levels) {
    onStep(levels);
    showFlag();
  }

  function showFlag() {
    const comparison = sizeComparison(zoom);
    flag.textContent = comparison && `全体は${comparison}`;
    flag.classList.toggle('shown', Boolean(comparison));
    clearTimeout(flagTimer);
    flagTimer = setTimeout(() => flag.classList.remove('shown'), 1800);
  }

  let held;
  tape.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || held || (event.pointerType === 'mouse' && event.ctrlKey)) return;
    tape.setPointerCapture(event.pointerId);
    held = { id: event.pointerId, at: upright ? event.clientY : -event.clientX, time: event.timeStamp, speed: 0 };
    onGrab();
    showFlag();
  });
  tape.addEventListener('pointermove', (event) => {
    if (event.pointerId !== held?.id) return;
    // The release of a mouse button can get lost, for example to a menu.
    if (event.pointerType === 'mouse' && !event.buttons) {
      held = undefined;
      return;
    }
    const at = upright ? event.clientY : -event.clientX;
    const levels = (at - held.at) * levelsPerPixel, elapsed = Math.max(1, event.timeStamp - held.time);
    // A short memory smooths the speed that the ruler is let go with.
    held.speed += (levels / elapsed - held.speed) * (1 - Math.exp(-elapsed / 30));
    held.at = at;
    held.time = event.timeStamp;
    if (levels) onScrub(levels);
    showFlag();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    tape.addEventListener(type, (event) => {
      if (event.pointerId !== held?.id) return;
      const { speed, time } = held;
      held = undefined;
      if (type === 'pointerup' && event.timeStamp - time < 60) onFling(speed);
    });
  }
  tape.addEventListener('wheel', (event) => {
    event.preventDefault();
    step(Math.max(-1.4, Math.min(1.4, -event.deltaY * (event.deltaMode === 1 ? 33 : 1) / 380)));
  }, { passive: false });
  tape.addEventListener('keydown', (event) => {
    const levels = { ArrowUp: 0.5, ArrowRight: 0.5, ArrowDown: -0.5, ArrowLeft: -0.5, PageUp: levelsPerDecade, PageDown: -levelsPerDecade }[event.key];
    if (levels) step(levels);
    else if (event.key === 'Home') onHome();
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  new ResizeObserver(layOut).observe(tape);

  return {
    // Chooses the exhibit: its limits, the level of the first view, and those of its sights.
    select(exhibit) {
      ({ start } = exhibit);
      const [min, max] = [exhibit.min, exhibit.max].map((level) => level === undefined ? undefined : level - start);
      range = { min, max };
      for (const { element } of places) element.remove();
      const mark = (kind, level) => {
        const element = document.createElement('i');
        element.className = kind;
        marks.append(element);
        return { element, level };
      };
      home = mark('start', 0);
      places = [
        ...[min, max].filter((level) => level !== undefined).map((level) => mark('stop', level)),
        ...[...new Set(exhibit.sights)].map((level) => mark('sight', level - start)),
        home,
      ];
      tape.setAttribute('aria-valuemin', String(min ?? -1000));
      tape.setAttribute('aria-valuemax', String(max ?? 100000));
      zoom = NaN;
    },
    // Moves the mark of the opening view to a zoom level.
    setHome(level) {
      if (home.level === level - start) return;
      home.level = level - start;
      place();
    },
    // Shows a zoom level. `telling` also says how large the whole figure would be.
    show(level, telling) {
      if (level - start === zoom) return;
      zoom = level - start;
      place();
      const [value, name] = magnificationParts(zoom);
      if (number.textContent !== value) number.textContent = value;
      if (unit.textContent !== name) unit.textContent = name;
      // While the ruler has the focus, every change of its value would be read out.
      clearTimeout(speakTimer);
      if (document.activeElement === tape) speakTimer = setTimeout(speak, speakTime);
      else speak();
      if (telling || flag.classList.contains('shown')) showFlag();
    },
  };
}
