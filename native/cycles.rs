//! Attracting cycles. A point belongs to the inside of the Mandelbrot set where the orbit of
//! 0 falls into one, and finding it with Newton's method is the proof.

use crate::orbit::power_of_two;
use crate::path::{Offset, Path, References, Walk, TINY};

/// The steps at which an orbit came closer to 0 than ever before. Only those that all later
/// ones are multiples of can be the period of its cycle, so the others are forgotten.
#[derive(Clone, Copy)]
pub struct Returns {
    pub nearest: f64,
    count: usize,
    steps: [u32; 12],
}

impl Returns {
    pub const NONE: Returns = Returns { nearest: f64::INFINITY, count: 0, steps: [0; 12] };

    #[inline(always)]
    pub fn add(&mut self, step: u32, distance: f64) -> bool {
        if distance < self.nearest {
            self.nearest = distance;
            self.push(step);
            return true;
        }
        false
    }

    #[inline(never)]
    fn push(&mut self, step: u32) {
        let mut kept = 0;
        for index in 0..self.count {
            if step % self.steps[index] == 0 {
                self.steps[kept] = self.steps[index];
                kept += 1;
            }
        }
        if kept == self.steps.len() {
            self.steps.copy_within(1.., 0);
            kept -= 1;
        }
        self.steps[kept] = step;
        self.count = kept + 1;
    }

    #[inline(always)]
    pub fn last(&self) -> u32 {
        if self.count == 0 { 1 } else { self.steps[self.count - 1].max(1) }
    }

    pub fn periods(&self) -> &[u32] {
        &self.steps[..self.count]
    }

    /// The first multiple of the latest return that is not below a number of steps.
    pub fn round_up(&self, steps: u32) -> u32 {
        let last = self.last();
        steps.div_ceil(last).saturating_mul(last)
    }
}

/// A cycle, by its point that Newton's method started from, and its multiplier λ.
#[derive(Clone, Copy)]
pub struct Cycle {
    pub period: u32,
    pub x: f64,
    pub y: f64,
    pub exponent: i32,
    pub lx: f64,
    pub ly: f64,
}

impl Cycle {
    #[inline(always)]
    pub fn is_attracting(&self) -> bool {
        self.lx * self.lx + self.ly * self.ly < 1.0
    }
}

/// Follows a point once around: returns z and the derivative by the start. In plain doubles,
/// for c = (cx, cy).
#[inline(always)]
fn turn(cx: f64, cy: f64, x: f64, y: f64, period: u32) -> (f64, f64, f64, f64) {
    let (mut zx, mut zy, mut ax, mut ay) = (x, y, 1.0, 0.0);
    for _ in 0..period {
        let next = 2.0 * (zx * ax - zy * ay);
        ay = 2.0 * (zx * ay + zy * ax);
        ax = next;
        let next = zx * zx - zy * zy + cx;
        zy = 2.0 * zx * zy + cy;
        zx = next;
    }
    (zx, zy, ax, ay)
}

/// Whether Newton's method may still find a cycle with a multiplier up to `largest`, after it
/// has moved from one multiplier to another. Its steps shrink fast near a cycle, and by half
/// where two cycles nearly meet.
#[inline(always)]
fn is_promising(ax: f64, ay: f64, lx: f64, ly: f64, largest: f64) -> bool {
    let (dx, dy) = (ax - lx, ay - ly);
    let size = (ax * ax + ay * ay).sqrt();
    size < 4.0 && !(size - 2.0 * (dx * dx + dy * dy).sqrt() > largest)
}

/// Newton's method for a point of a cycle near (x, y), with a multiplier up to `largest`.
/// turn(x, y) follows a point once around and returns z and the derivative by the start.
#[inline(always)]
pub fn solve_by(
    turn: impl Fn(f64, f64) -> (f64, f64, f64, f64),
    x: f64,
    y: f64,
    period: u32,
    largest: f64,
) -> Option<Cycle> {
    let (mut x, mut y) = (x, y);
    let (mut lx, mut ly) = (f64::INFINITY, 0.0);
    for _ in 0..16 {
        let (zx, zy, ax, ay) = turn(x, y);
        if !is_promising(ax, ay, lx, ly, largest) {
            return None;
        }
        // The multiplier converges quadratically: the next change is below 1e-12.
        if (ax - lx).abs() + (ay - ly).abs() < 1e-6 {
            return Some(Cycle { period, x, y, exponent: 0, lx: ax, ly: ay });
        }
        (lx, ly) = (ax, ay);
        let (hx, hy) = (ax - 1.0, ay);
        let size = hx * hx + hy * hy;
        let (gx, gy) = (zx - x, zy - y);
        x -= (gx * hx + gy * hy) / size;
        y -= (gy * hx - gx * hy) / size;
    }
    None
}

/// solve_by() in plain doubles.
pub fn solve_plain(cx: f64, cy: f64, x: f64, y: f64, period: u32, largest: f64) -> Option<Cycle> {
    solve_by(|x, y| turn(cx, cy, x, y, period), x, y, period, largest)
}

/// Goes back from a cycle to the shorter one that it repeats, if there is one: `near` is
/// Newton's method for a period, starting from a point of the cycle. A repeated cycle has a
/// power of the multiplier, up to `error`.
pub fn shortest(mut cycle: Cycle, error: f64, near: impl Fn(&Cycle, u32) -> Option<Cycle>) -> Cycle {
    let (mut rest, mut times) = (cycle.period, 2);
    while rest > 1 {
        if times * times > rest {
            times = rest;
        }
        if rest % times != 0 {
            times += 1;
            continue;
        }
        rest /= times;
        if let Some(part) = near(&cycle, cycle.period / times) {
            let (mut px, mut py) = (part.lx, part.ly);
            for _ in 1..times {
                (px, py) = (px * part.lx - py * part.ly, px * part.ly + py * part.lx);
            }
            if (px - cycle.lx).abs() + (py - cycle.ly).abs() < error {
                cycle = part;
            }
        }
    }
    cycle
}

/// Looks for a cycle whose period is not known for sure, but divides `period`, for the c at an
/// offset from the reference, starting from (x, y) 2^exponent.
pub fn find(
    references: &References,
    ox: f64,
    oy: f64,
    start: (f64, f64, i32),
    period: u32,
    largest: f64,
) -> Option<Cycle> {
    let cycle = solve(references, ox, oy, start, period, largest)?;
    Some(shortest(cycle, 1e-6, |from, period| solve(references, ox, oy, (from.x, from.y, from.exponent), period, largest)))
}

/// solve_plain() for the c at an offset from the reference, starting from (x, y) 2^exponent.
pub fn solve(
    references: &References,
    ox: f64,
    oy: f64,
    start: (f64, f64, i32),
    period: u32,
    largest: f64,
) -> Option<Cycle> {
    if references.plain {
        return solve_plain(ox, oy, start.0, start.1, period, largest);
    }
    let (mut x, mut y, unit) = start;
    let offset = Offset { x: ox, y: oy, r: 0.0 };
    let (mut lx, mut ly) = (f64::INFINITY, 0.0);
    for _ in 0..16 {
        let walk = Walk { exponent: unit, critical: true, index: 0, steps: 0, record: u32::MAX };
        let mut path = Path { x, y, vx: 1.0, vy: 0.0, walk };
        if unit > TINY && unit != 0 {
            let factor = power_of_two(unit);
            path = Path { x: x * factor, y: y * factor, vx: factor, vy: 0.0, walk: Walk { exponent: 0, ..walk } };
        }
        while path.walk.steps < period {
            let (zx, zy) = path.point(references);
            if !(zx * zx + zy * zy < 1e4) {
                return None;
            }
            path.rebase(references, zx, zy);
            path.advance(references, &offset, true, period);
        }
        let factor = power_of_two(path.walk.exponent - unit);
        let (ax, ay) = (path.vx * factor, path.vy * factor);
        if !is_promising(ax, ay, lx, ly, largest) {
            return None;
        }
        if (ax - lx).abs() + (ay - ly).abs() < 1e-6 {
            return Some(Cycle { period, x, y, exponent: unit, lx: ax, ly: ay });
        }
        (lx, ly) = (ax, ay);
        let (zx, zy, exponent) = path.walk.point(references, path.x, path.y);
        let shrink = power_of_two(exponent - unit);
        let (hx, hy) = (ax - 1.0, ay);
        let size = hx * hx + hy * hy;
        let (gx, gy) = (zx * shrink - x, zy * shrink - y);
        x -= (gx * hx + gy * hy) / size;
        y -= (gy * hx - gx * hy) / size;
    }
    None
}
