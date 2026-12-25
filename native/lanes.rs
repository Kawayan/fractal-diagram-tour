//! The last part of the orbits, where every point goes its own way: plain floating point,
//! several points at a time. A lane takes over the next point as soon as its orbit has ended.
//! Orbits that take long get shortcuts through the small copies that they circle in.
//!
//! A point leaves its tile when the orbits of neighbors lie about a hundredth apart. From
//! there on, single precision places it within a thousandth of a pixel, so most points run
//! in eight lanes; those whose neighbors come very close again run in four of doubles.

use crate::batch::{Batch, Escape, Runner, BATCH};
use crate::cycles::Cycle;
use crate::points::{Rules, UNDECIDED};
use crate::race::{race, Settings, MOST_LANES, NEAR, PEAK, ROWS, STRIDE, WX, WY, X, Y};
use crate::shortcuts::{Flight, Shortcuts};
use crate::turns::{is_outdated, TurnCache};
use crate::vector::Vector;

/// Steps up to the first test for a cycle. Each test waits twice as long as the one before.
const FIRST_TEST: u32 = 64;
/// Turns by shortcuts before the first test for a cycle.
const FIRST_CHECK: u32 = 4;
/// Points that have waited so many steps for a test get shortcuts.
const PATIENCE: u32 = 256;

#[derive(Clone, Copy)]
struct Lane {
    runner: usize,
    /// The steps of the point, less those of the lane.
    start: u32,
    /// The clock at which to look at the lane again, and the steps between such looks.
    due: u32,
    wait: u32,
    /// The largest squared derivative before the last test.
    mark: f64,
    /// Turns taken by shortcuts, and their number at which to look for a cycle.
    turns: u32,
    check: u32,
    /// The squared derivative at the last such test.
    slope: f64,
}

/// Follows the first `count` points of a list of the batch to their ends. Those with too
/// small a derivative end up in `batch.unsteady`.
pub fn run<V: Vector>(
    batch: &mut Batch,
    turns: &mut TurnCache,
    runners: impl Fn(&Batch) -> &[Runner; BATCH],
    count: usize,
    rules: &Rules,
    settings: &Settings,
) {
    let lanes = 2 * V::LANES;
    let zero = V::number(0.0);
    let mut rows = [[zero; MOST_LANES]; ROWS];
    let mut lane = [Lane { runner: 0, start: 0, due: u32::MAX, wait: 0, mark: 0.0, turns: 0, check: 0, slope: 0.0 }; MOST_LANES];
    let mut shortcuts = [Shortcuts::NONE; MOST_LANES];
    // One bit for each lane that follows a point, and for each that has shortcuts.
    let (mut alive, mut short) = (0u32, 0u32);
    let mut clock = 0u32;
    let mut next = 0;

    macro_rules! refill {
        ($place:expr) => {
            short &= !(1 << $place);
            shortcuts[$place] = Shortcuts::NONE;
            rows[PEAK][$place] = zero;
            rows[NEAR][$place] = V::number(-1.0);
            if next < count {
                let runner = &runners(batch)[next];
                for (row, value) in [runner.x, runner.y, runner.wx, runner.wy, runner.cx, runner.cy].into_iter().enumerate() {
                    rows[row][$place] = V::number(value);
                }
                let wait = FIRST_TEST.min(rules.limit - runner.steps.min(rules.limit)).max(1);
                let start = runner.steps.wrapping_sub(clock);
                lane[$place] =
                    Lane { runner: next, start, due: clock + wait, wait, mark: 0.0, turns: 0, check: FIRST_CHECK, slope: 0.0 };
                alive |= 1 << $place;
                next += 1;
            } else {
                // An empty lane rests at 0.
                for row in 0..PEAK {
                    rows[row][$place] = zero;
                }
                lane[$place].due = u32::MAX;
                alive &= !(1 << $place);
            }
        };
    }
    for place in 0..lanes {
        refill!(place);
    }

    while alive != 0 {
        let stop = lane[..lanes].iter().fold(u32::MAX, |stop, lane| stop.min(lane.due));
        let (before, mut ended, close) = if short == 0 {
            race::<V, false>(&mut rows, rules, settings, alive, &mut clock, stop)
        } else {
            race::<V, true>(&mut rows, rules, settings, alive, &mut clock, stop)
        };
        for place in 0..lanes {
            if (ended | close) >> place & 1 == 0 && clock < lane[place].due {
                continue;
            }
            let runner = runners(batch)[lane[place].runner];
            let Runner { point, cx, cy, .. } = runner;
            let point = point as usize;
            if close >> place & 1 != 0 {
                let [x, y, wx, wy] = core::array::from_fn(|row| V::value(before[row][place]));
                let steps = lane[place].start.wrapping_add(clock - STRIDE);
                let mut flight = Flight { x, y, wx, wy, steps };
                match take_turns(&shortcuts[place], &mut flight, &mut lane[place], &runner, V::value(rows[NEAR][place]), rules, settings) {
                    Way::Blocked => {}
                    Way::Dense => {
                        batch.crowd(point, flight.steps);
                        refill!(place);
                        continue;
                    }
                    Way::Caught(cycle) => {
                        let steepness = wx * wx + wy * wy;
                        catch(batch, turns, &runner, &cycle, steepness, settings.h, steps);
                        refill!(place);
                        continue;
                    }
                    Way::Further => {
                        for (row, value) in [flight.x, flight.y, flight.wx, flight.wy].into_iter().enumerate() {
                            rows[row][place] = V::number(value);
                        }
                        let steepness = flight.wx * flight.wx + flight.wy * flight.wy;
                        rows[PEAK][place] = V::number(steepness.max(V::value(rows[PEAK][place])));
                        rows[NEAR][place] = V::number(shortcuts[place].reach(steepness));
                        lane[place].start = flight.steps.wrapping_sub(clock);
                        lane[place].due = lane[place].due.min(clock + (rules.limit - flight.steps.min(rules.limit)));
                        ended |= 1 << place;
                    }
                }
            }
            if ended >> place & 1 == 0 && clock < lane[place].due {
                continue;
            }
            let value = |row: usize| V::value(rows[row][place]);
            let (x, y, wx, wy) = (value(X), value(Y), value(WX), value(WY));
            let (size, steep) = (x * x + y * y, wx * wx + wy * wy);
            let Lane { start, due, wait, mark, .. } = lane[place];
            let steps = start.wrapping_add(clock);
            if !(size <= rules.bounded) {
                batch.escape(Escape { x, y, wx, wy, cx, cy, steps, point: point as u32 });
            } else if steep > rules.roughest {
                batch.crowd(point, steps);
            } else if steep < settings.lowest {
                batch.settle(rules, &runner, x, y, steps);
            } else if clock < due && steps < rules.limit {
                continue;
            } else {
                // Orbits that take long most likely circle through a small copy, or are caught
                // by a cycle: within its reach the derivative no longer grows.
                let peak = value(PEAK);
                let suspicious = settings.searching && (peak < 1.5 * mark || steps >= rules.limit);
                if (suspicious || wait > PATIENCE) && is_outdated(shortcuts[place].longest, steps) {
                    shortcuts[place] = turns.at(batch.columns[point], batch.rows[point], cx, cy, settings.h, steps);
                    short |= u32::from(!shortcuts[place].is_empty()) << place;
                    rows[NEAR][place] = V::number(shortcuts[place].reach(steep));
                }
                let found =
                    if suspicious { shortcuts[place].find_cycle(&Flight { x, y, wx, wy, steps }) } else { None };
                if let Some(cycle) = found {
                    catch(batch, turns, &runner, &cycle, steep, settings.h, steps);
                } else if steps >= rules.limit {
                    batch.fates[point] = UNDECIDED;
                } else {
                    let wait = (2 * wait).min(rules.limit - steps);
                    lane[place] = Lane { due: clock + wait, wait, mark: peak, ..lane[place] };
                    rows[PEAK][place] = zero;
                    continue;
                }
            }
            refill!(place);
        }
    }
}

/// Ends the way of a point that a cycle attracts.
pub fn catch(batch: &mut Batch, turns: &mut TurnCache, runner: &Runner, cycle: &Cycle, steepness: f64, h: f64, steps: u32) {
    let point = runner.point as usize;
    let next = turns
        .at(batch.columns[point], batch.rows[point], runner.cx + h, runner.cy, h, steps)
        .solve(cycle.x, cycle.y, cycle.period, 4.0, steepness);
    batch.attract(point, cycle, next);
}

/// What comes of a pass close to 0.
enum Way {
    /// There is no shortcut from here.
    Blocked,
    Further,
    /// The point is too close to the boundary to have a color.
    Dense,
    Caught(Cycle),
}

/// Takes shortcuts from the first point of the last stride that is close enough to 0.
#[inline(never)]
fn take_turns(
    shortcuts: &Shortcuts,
    flight: &mut Flight,
    lane: &mut Lane,
    runner: &Runner,
    near: f64,
    rules: &Rules,
    settings: &Settings,
) -> Way {
    for _ in 0..STRIDE {
        if flight.x * flight.x + flight.y * flight.y <= near {
            break;
        }
        flight.step(runner.cx, runner.cy, settings.h);
    }
    let mut way = Way::Blocked;
    loop {
        let most = lane.check - lane.turns;
        let (taken, dense) = shortcuts.follow(flight, settings.h, settings.lowest, rules, most);
        lane.turns += taken;
        if dense {
            return Way::Dense;
        }
        if taken > 0 {
            way = Way::Further;
        }
        if taken < most {
            return way;
        }
        lane.check *= 2;
        // After n turns towards a cycle the derivative is proportional to 1 - λⁿ, so twice as
        // many at most double it.
        let slope = flight.steepness();
        let suspicious = slope < 4.4 * lane.slope;
        lane.slope = slope;
        if settings.searching && suspicious {
            if let Some(cycle) = shortcuts.find_cycle(flight) {
                return Way::Caught(cycle);
            }
        }
    }
}
