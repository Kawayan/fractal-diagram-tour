//! The points of one call: where they are, how their orbits end, and the lists of those that
//! are still on their way.

use core::arch::wasm32::*;

use crate::cycles::Cycle;
use crate::lanes::run;
use crate::points::{Rules, DENSE, ESCAPED, INSIDE};
use crate::race::Settings;
use crate::turns::TurnCache;
use crate::vector::{log2, Double, Single};

/// The most points of one call.
pub const BATCH: usize = 4096;

/// A point that goes on alone after some steps, with z, its derivative w per pixel, and c.
#[derive(Clone, Copy)]
pub struct Runner {
    pub x: f64,
    pub y: f64,
    pub wx: f64,
    pub wy: f64,
    pub cx: f64,
    pub cy: f64,
    pub steps: u32,
    pub point: u32,
}

/// A point outside the circle that holds all bounded orbits.
pub type Escape = Runner;

pub struct Batch {
    pub columns: [f64; BATCH],
    pub rows: [f64; BATCH],
    pub values: [[f64; 4]; BATCH],
    pub fates: [u8; BATCH],
    /// Points whose derivative allows single precision, and double precision.
    pub fast: List,
    pub wide: List,
    escapes: List,
    /// Points whose derivative has become too small, and the steps at which that showed.
    pub unsteady: List,
    pub unsteady_steps: [u32; BATCH],
}

pub struct List {
    pub items: [Runner; BATCH],
    pub count: usize,
}

impl List {
    #[inline(always)]
    pub fn push(&mut self, runner: Runner) {
        if self.count < BATCH {
            self.items[self.count] = runner;
            self.count += 1;
        }
    }
}

impl Batch {
    pub fn clear(&mut self) {
        self.fast.count = 0;
        self.wide.count = 0;
        self.escapes.count = 0;
        self.unsteady.count = 0;
    }

    #[inline(always)]
    pub fn escape(&mut self, escape: Escape) {
        self.escapes.push(escape);
    }

    /// Follows the points of the first list. Those for which single precision is not enough
    /// start once more in the second one.
    pub fn run_fast(&mut self, turns: &mut TurnCache, rules: &Rules, settings: &Settings) {
        let count = core::mem::take(&mut self.fast.count);
        run::<Single>(self, turns, |batch| &batch.fast.items, count, rules, settings);
        for place in 0..core::mem::take(&mut self.unsteady.count) {
            self.wide.push(self.unsteady.items[place]);
        }
    }

    /// Follows the points of the second list. Those for which double precision is not enough
    /// end up in `unsteady`.
    pub fn run_wide(&mut self, turns: &mut TurnCache, rules: &Rules, settings: &Settings) {
        let count = core::mem::take(&mut self.wide.count);
        run::<Double>(self, turns, |batch| &batch.wide.items, count, rules, settings);
    }

    /// Ends the way of a point that is much closer to the boundary than its neighbors.
    #[inline(always)]
    pub fn crowd(&mut self, point: usize, steps: u32) {
        self.fates[point] = DENSE;
        self.values[point] = [f64::from(steps), 0.0, 0.0, 0.0];
    }

    /// Ends the way of a point whose orbit a cycle attracts. `next` is the cycle of the
    /// pixel to the right.
    pub fn attract(&mut self, point: usize, cycle: &Cycle, next: Option<Cycle>) {
        let (dx, dy) = next.map_or((0.0, 0.0), |next| (next.lx - cycle.lx, next.ly - cycle.ly));
        self.fates[point] = INSIDE;
        self.values[point] = [cycle.lx, cycle.ly, dx, dy];
    }

    /// Ends the way of a point whose derivative has become too small for its precision: it
    /// has fallen into the trap of a Julia set, or needs to be followed more exactly.
    #[inline(never)]
    pub fn settle(&mut self, rules: &Rules, runner: &Runner, x: f64, y: f64, steps: u32) {
        if rules.traps(x, y) {
            self.fates[runner.point as usize] = INSIDE;
            self.values[runner.point as usize] = [0.0; 4];
        } else {
            self.unsteady_steps[self.unsteady.count.min(BATCH - 1)] = steps;
            self.unsteady.push(*runner);
        }
    }

    /// Writes the smooth counts of all escaped points and their gradients per pixel. Three
    /// more steps lead so far out that the count does not depend on where it is taken.
    pub fn finish(&mut self) {
        let count = self.escapes.count;
        for first in (0..count).step_by(2) {
            let a = self.escapes.items[first];
            let b = self.escapes.items[(first + 1).min(count - 1)];
            let (mut x, mut y) = (f64x2(a.x, b.x), f64x2(a.y, b.y));
            let (mut wx, mut wy) = (f64x2(a.wx, b.wx), f64x2(a.wy, b.wy));
            let (cx, cy) = (f64x2(a.cx, b.cx), f64x2(a.cy, b.cy));
            for _ in 0..3 {
                let (two_x, two_y) = (f64x2_add(x, x), f64x2_add(y, y));
                let next = f64x2_sub(f64x2_mul(two_x, wx), f64x2_mul(two_y, wy));
                wy = f64x2_add(f64x2_mul(two_x, wy), f64x2_mul(two_y, wx));
                wx = next;
                let next = f64x2_add(f64x2_sub(f64x2_mul(x, x), f64x2_mul(y, y)), cx);
                y = f64x2_add(f64x2_mul(two_x, y), cy);
                x = next;
            }
            let size = f64x2_add(f64x2_mul(x, x), f64x2_mul(y, y));
            // log2 |z|, and the slope -1 / (ln 2 · ln |z| · |z|²).
            let logarithm = f64x2_mul(log2(size), f64x2_splat(0.5));
            let ln2_squared = core::f64::consts::LN_2 * core::f64::consts::LN_2;
            let slope = f64x2_div(f64x2_splat(-1.0 / ln2_squared), f64x2_mul(logarithm, size));
            let steps = f64x2(f64::from(a.steps) + 4.0, f64::from(b.steps) + 4.0);
            let smooth = f64x2_sub(steps, log2(logarithm));
            let right = f64x2_mul(slope, f64x2_add(f64x2_mul(wx, x), f64x2_mul(wy, y)));
            let up = f64x2_mul(slope, f64x2_sub(f64x2_mul(wx, y), f64x2_mul(wy, x)));
            macro_rules! write {
                ($runner:expr, $lane:literal) => {
                    self.fates[$runner.point as usize] = ESCAPED;
                    self.values[$runner.point as usize] = [
                        f64x2_extract_lane::<$lane>(smooth),
                        f64x2_extract_lane::<$lane>(right),
                        f64x2_extract_lane::<$lane>(up),
                        0.0,
                    ];
                };
            }
            write!(a, 0);
            write!(b, 1);
        }
    }
}
