import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagrams } from '../src/diagrams/diagram-catalog.js';
import { createGrandTour, groupOrder, planGrandTour } from '../src/ui/grand-tour.js';

test('the grand tour visits every highlight once and switches group between stops', () => {
  const stops = planGrandTour();
  const highlights = Object.entries(diagrams).flatMap(([name, { highlights }]) => highlights.map((_, index) => `${name}:${index}`));
  assert.deepEqual(stops.map(({ diagram, index }) => `${diagram}:${index}`).toSorted(), highlights.toSorted());
  // Every first highlight comes before any second highlight.
  const firstLap = stops.findIndex(({ index }) => index === 1);
  assert(stops.slice(0, firstLap).every(({ index }) => index === 0));
  assert.equal(firstLap, Object.keys(diagrams).length);
  // The first stops take one exhibit from each group in the order of the groups.
  assert.deepEqual(stops.slice(0, groupOrder.length).map(({ diagram }) => diagrams[diagram].group), groupOrder);
  // Neighbors share a group only once the other groups have run out.
  const groups = new Set(Object.values(diagrams).map(({ group }) => group));
  assert.equal(groups.size, groupOrder.length);
  const repeats = stops.slice(0, firstLap).filter((stop, i, lap) => i > 0 && diagrams[stop.diagram].group === diagrams[lap[i - 1].diagram].group);
  const largest = Math.max(...groupOrder.map((group) => Object.values(diagrams).filter((exhibit) => exhibit.group === group).length));
  const second = groupOrder.map((group) => Object.values(diagrams).filter((exhibit) => exhibit.group === group).length)
    .toSorted((a, b) => b - a)[1];
  assert(repeats.length <= largest - second, `${repeats.length} repeated groups`);
});

function fakeClock() {
  let time = 0;
  let nextId = 0;
  const timers = new Map();
  return {
    now: () => time,
    setTimer: (callback, delay) => { timers.set(++nextId, { callback, at: time + delay }); return nextId; },
    clearTimer: (id) => timers.delete(id),
    advance(ms) {
      const end = time + ms;
      for (;;) {
        const [id, due] = [...timers].toSorted((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (!due || due.at > end) break;
        timers.delete(id);
        time = due.at;
        due.callback();
      }
      time = end;
    },
    pending: () => timers.size,
  };
}

test('the grand tour waits after each arrival, and pauses, resumes, skips and stops', () => {
  const clock = fakeClock();
  const stops = [{ diagram: 'koch', index: 0 }, { diagram: 'julia', index: 0 }, { diagram: 'koch', index: 1 }];
  const visits = [];
  const tour = createGrandTour({ stops, dwell: 1000, visit: (stop) => visits.push(stop), ...clock });
  assert.equal(tour.active, false);

  tour.start('julia');
  assert.deepEqual(visits, [stops[1]]);
  assert(tour.active && tour.moving);
  // Nothing happens until the camera arrives.
  clock.advance(5000);
  assert.equal(visits.length, 1);
  tour.arrived();
  clock.advance(999);
  assert.equal(visits.length, 1);
  clock.advance(1);
  assert.deepEqual(visits.at(-1), stops[2]);

  // Pausing while moving holds the tour after arrival.
  tour.togglePause();
  tour.arrived();
  clock.advance(5000);
  assert.equal(visits.length, 2);
  tour.togglePause();
  clock.advance(1000);
  assert.deepEqual(visits.at(-1), stops[0], 'the tour starts over after the last stop');

  // Pausing while waiting keeps the remaining time.
  tour.arrived();
  clock.advance(400);
  tour.togglePause();
  clock.advance(5000);
  assert.equal(visits.length, 3);
  tour.togglePause();
  clock.advance(599);
  assert.equal(visits.length, 3);
  clock.advance(1);
  assert.deepEqual(visits.at(-1), stops[1]);

  // Skipping moves on at once, also before arrival.
  tour.skip();
  assert.deepEqual(visits.at(-1), stops[2]);
  assert.equal(tour.position, 2);

  // Arrivals of moves the tour did not start are ignored after stopping.
  tour.stop();
  assert.equal(tour.active, false);
  assert.equal(tour.current, undefined);
  tour.arrived();
  clock.advance(5000);
  assert.equal(visits.length, 5);
  assert.equal(clock.pending(), 0);
});

test('the grand tour starts at the beginning for an exhibit it does not visit', () => {
  const visits = [];
  const tour = createGrandTour({ stops: planGrandTour(), visit: (stop) => visits.push(stop), ...fakeClock() });
  tour.start('unknown');
  assert.equal(tour.position, 0);
  assert.equal(visits[0].diagram, planGrandTour()[0].diagram);
});
