import { diagrams } from '../diagrams/diagram-catalog.js';

// The order in which the grand tour takes the groups. It switches group at every stop.
export const groupOrder = ['patterns', 'complex', 'geometry', 'growth', 'solid'];

// Lists the stops of the grand tour: every exhibit's first highlight, then every second one, and
// so on. Within a lap the stops take one exhibit from each group in turn, so
// neighboring stops come from different groups while a group still has exhibits left.
export function planGrandTour(catalog = diagrams) {
  const groups = groupOrder.map((group) => Object.keys(catalog).filter((name) => catalog[name].group === group));
  const laps = Math.max(...Object.values(catalog).map(({ highlights }) => highlights.length));
  const stops = [];
  for (let index = 0; index < laps; index++) {
    const queues = groups.map((names) => names.filter((name) => catalog[name].highlights[index]));
    while (queues.some((queue) => queue.length)) {
      for (const queue of queues) if (queue.length) stops.push({ diagram: queue.shift(), index });
    }
  }
  return stops;
}

// Steps through the stops. visit(stop) shows a stop and starts the camera move; the
// explorer calls arrived() when the move ends, and the tour stays there for dwell ms
// before it visits the next stop. After the last stop it starts over.
export function createGrandTour({
  stops, visit, onChange, dwell = 5000,
  now = () => performance.now(), setTimer = setTimeout, clearTimer = clearTimeout,
}) {
  let position = -1;
  let state = 'idle';
  let paused = false;
  let timer;
  let remaining = dwell;
  let dwellStart = 0;

  function clear() {
    if (timer !== undefined) clearTimer(timer);
    timer = undefined;
  }

  function wait() {
    dwellStart = now();
    timer = setTimer(() => {
      timer = undefined;
      go(position + 1);
    }, remaining);
  }

  function go(next) {
    clear();
    position = (next + stops.length) % stops.length;
    state = 'moving';
    remaining = dwell;
    onChange?.(tour);
    visit(stops[position]);
  }

  const tour = {
    get active() { return state !== 'idle'; },
    get paused() { return paused; },
    get moving() { return state === 'moving'; },
    get position() { return position; },
    get current() { return state === 'idle' ? undefined : stops[position]; },
    get total() { return stops.length; },
    // Starts at the first stop of the named exhibit, or at the beginning.
    start(diagram) {
      paused = false;
      const first = stops.findIndex((stop) => stop.diagram === diagram);
      go(Math.max(0, first));
    },
    stop() {
      if (state === 'idle') return;
      clear();
      state = 'idle';
      paused = false;
      onChange?.(tour);
    },
    togglePause() {
      if (state === 'idle') return;
      paused = !paused;
      if (state === 'dwelling') {
        if (paused) {
          clear();
          remaining = Math.max(0, remaining - (now() - dwellStart));
        } else wait();
      }
      onChange?.(tour);
    },
    skip() {
      if (state !== 'idle') go(position + 1);
    },
    arrived() {
      if (state !== 'moving') return;
      state = 'dwelling';
      if (!paused) wait();
      onChange?.(tour);
    },
  };
  return tour;
}
