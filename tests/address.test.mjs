import assert from 'node:assert/strict';
import test from 'node:test';
import { createAddress } from '../src/view/address.js';

// A page with a history of addresses and a clock that only moves when told to.
function fakePage(hash = '') {
  const entries = [hash], timers = new Map(), listeners = {};
  let place = 0, id = 0, now = 0;
  const go = (step) => {
    place += step;
    listeners.hashchange();
  };
  return {
    location: { get hash() { return entries[place]; } },
    history: {
      replaceState(_, __, address) { entries[place] = address; },
      pushState(_, __, address) { entries.splice(++place, Infinity, address); },
    },
    addEventListener(type, listener) { listeners[type] = listener; },
    setTimeout(run, delay) {
      timers.set(++id, { run, at: now + delay });
      return id;
    },
    clearTimeout(timer) { timers.delete(timer); },
    // For the tests
    entries,
    back: () => go(-1),
    // The browser tells of the new address in two steps, with other tasks in between.
    backSlowly(ms) {
      place--;
      listeners.popstate();
      this.pass(ms);
      listeners.hashchange();
    },
    enter(address) {
      entries.splice(++place, Infinity, address);
      listeners.hashchange();
    },
    leavePage: () => listeners.pagehide(),
    pass(ms) {
      now += ms;
      for (const [timer, { run, at }] of [...timers]) {
        if (at > now) continue;
        timers.delete(timer);
        run();
      }
    },
  };
}

function setup() {
  const page = fakePage(), restored = [];
  const state = { hash: '#a' };
  const address = createAddress({ page, describe: () => state.hash, restore: (hash) => restored.push(hash) });
  return { page, restored, state, address };
}

test('the address follows a moving view, but not more than twice a second', () => {
  const { page, state, address } = setup();
  let changes = 0;
  const { replaceState } = page.history;
  page.history.replaceState = (...entry) => {
    changes++;
    replaceState(...entry);
  };
  for (let frame = 1; frame <= 200; frame++) {
    state.hash = `#a${frame}`;
    address.update();
    page.pass(16);
  }
  assert(changes >= 5 && changes <= 6, `${changes} changes in 3.2 s`);
  // The view in which it comes to rest is the last one written.
  page.pass(500);
  assert.deepEqual(page.entries, ['#a200']);
});

test('leaving an exhibit in the middle of a motion keeps its place in the history', () => {
  const { page, state, address } = setup();
  address.update();
  page.pass(500);
  address.leave();
  for (let frame = 1; frame <= 60; frame++) {
    state.hash = `#tour${frame}`;
    address.update();
    page.pass(16);
  }
  assert.equal(page.entries.length, 2);
  assert.equal(page.entries[0], '#a');
});

test('what changed without a word is written before another exhibit comes', () => {
  const { page, state, address } = setup();
  address.update();
  page.pass(500);
  state.hash = '#a-played';
  address.leave();
  assert.deepEqual(page.entries, ['#a-played']);
});

test('another exhibit gets an entry of its own in the history', () => {
  const { page, restored, state, address } = setup();
  address.update();
  page.pass(500);
  state.hash = '#a-zoomed';
  address.update();
  // The last view of the exhibit is kept, even if it has not reached the address yet.
  address.leave();
  state.hash = '#b';
  address.update();
  page.pass(500);
  assert.deepEqual(page.entries, ['#a-zoomed', '#b']);
  state.hash = '#b-zoomed';
  address.update();
  page.pass(500);
  assert.deepEqual(page.entries, ['#a-zoomed', '#b-zoomed']);
  page.back();
  assert.deepEqual(restored, ['#a-zoomed']);
});

test('several exhibits in quick succession leave one entry', () => {
  const { page, state, address } = setup();
  address.update();
  page.pass(500);
  for (const hash of ['#b', '#c', '#d']) {
    address.leave();
    state.hash = hash;
    address.update();
    page.pass(100);
  }
  page.pass(500);
  assert.deepEqual(page.entries, ['#a', '#d']);
});

test('an entered address is shown and not overwritten by a view that was waiting', () => {
  const { page, restored, address } = setup();
  address.update();
  page.enter('#typed');
  assert.deepEqual(restored, ['#typed']);
  page.pass(1000);
  assert.equal(page.location.hash, '#typed');
});

test('a view that is waiting is written when the page is left', () => {
  const { page, address } = setup();
  address.update();
  page.leavePage();
  assert.equal(page.location.hash, '#a');
});

test('a browser that refuses to change the address does no harm', () => {
  const { page, state, address } = setup();
  page.history.replaceState = () => { throw new DOMException('Too many calls', 'SecurityError'); };
  address.update();
  page.pass(500);
  assert.deepEqual(page.entries, ['']);
  state.hash = undefined;
  address.update();
  page.pass(500);
  assert.deepEqual(page.entries, ['']);
});

test('a view on the move does not replace the entry that Back returns to', () => {
  const { page, restored, state, address } = setup();
  address.update();
  page.pass(500);
  address.leave();
  state.hash = '#b';
  address.update();
  page.pass(500);
  state.hash = '#b2';
  address.update();
  page.pass(400);
  page.backSlowly(200);
  assert.deepEqual(page.entries, ['#a', '#b']);
  assert.deepEqual(restored, ['#a']);
});
