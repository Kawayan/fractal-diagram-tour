//! Shortcuts of one point, and its cycle, which is a cycle of their short polynomials as well.

use core::arch::wasm32::*;

use crate::cycles::{shortest, solve_by, Cycle};
use crate::orbit::length_of;
use crate::points::Rules;

/// Powers of w, of which the last one only tells how good the others are.
pub const POWERS: usize = 9;
/// Shortcuts kept for a point.
pub const MOST: usize = 4;
/// Close returns of an orbit that are tested for a cycle. Next to the limit of a cascade of
/// doubled periods there is one for each doubling.
const MOST_TRIES: u32 = 12;
/// The error allowed for one turn, in pixels.
const TURN_ERROR: f64 = 1e-4;

#[derive(Clone, Copy)]
pub struct Complex {
    pub x: f64,
    pub y: f64,
}

pub const ZERO: Complex = Complex { x: 0.0, y: 0.0 };

impl Complex {
    #[inline(always)]
    pub fn times(self, other: Complex) -> Complex {
        Complex { x: self.x * other.x - self.y * other.y, y: self.x * other.y + self.y * other.x }
    }

    #[inline(always)]
    pub fn plus(self, other: Complex) -> Complex {
        Complex { x: self.x + other.x, y: self.y + other.y }
    }

    #[inline(always)]
    pub fn scaled(self, factor: f64) -> Complex {
        Complex { x: self.x * factor, y: self.y * factor }
    }

    pub fn size(self) -> f64 {
        length_of(self.x, self.y)
    }
}

/// A polynomial of degree 7. The lanes hold the even and the odd powers.
#[derive(Clone, Copy)]
struct Polynomial {
    x: [v128; 4],
    y: [v128; 4],
}

impl Polynomial {
    fn new(factors: &[Complex; POWERS]) -> Polynomial {
        Polynomial {
            x: core::array::from_fn(|pair| f64x2(factors[2 * pair].x, factors[2 * pair + 1].x)),
            y: core::array::from_fn(|pair| f64x2(factors[2 * pair].y, factors[2 * pair + 1].y)),
        }
    }

    #[inline(always)]
    fn at(&self, w: Complex, square: (v128, v128)) -> Complex {
        let (mut x, mut y) = (self.x[3], self.y[3]);
        for pair in (0..3).rev() {
            (x, y) = (
                f64x2_add(f64x2_sub(f64x2_mul(x, square.0), f64x2_mul(y, square.1)), self.x[pair]),
                f64x2_add(f64x2_add(f64x2_mul(x, square.1), f64x2_mul(y, square.0)), self.y[pair]),
            );
        }
        let odd = Complex { x: f64x2_extract_lane::<1>(x), y: f64x2_extract_lane::<1>(y) };
        odd.times(w).plus(Complex { x: f64x2_extract_lane::<0>(x), y: f64x2_extract_lane::<0>(y) })
    }
}

/// z ↦ the point after `period` steps, as a polynomial in w = z², and its derivatives.
#[derive(Clone, Copy)]
struct Shortcut {
    period: u32,
    /// The error is small enough where strict |z|³² ≤ |dz/dc per pixel|².
    strict: f64,
    /// Close to 0 a turn is like z ↦ a z² + b, a copy of the map |a| times smaller. This is
    /// |a|², by which squared derivatives there compare with those of the whole.
    magnified: f64,
    value: Polynomial,
    by_w: Polynomial,
    by_c: Polynomial,
}

impl Shortcut {
    #[inline(always)]
    fn after(&self, w: Complex) -> [Complex; 3] {
        let square = w.times(w);
        let square = (f64x2_splat(square.x), f64x2_splat(square.y));
        [self.value.at(w, square), self.by_w.at(w, square), self.by_c.at(w, square)]
    }
}

/// An orbit and its derivative by c, per pixel.
#[derive(Clone, Copy)]
pub struct Flight {
    pub x: f64,
    pub y: f64,
    pub wx: f64,
    pub wy: f64,
    pub steps: u32,
}

impl Flight {
    fn size(&self) -> f64 {
        self.x * self.x + self.y * self.y
    }

    pub fn steepness(&self) -> f64 {
        self.wx * self.wx + self.wy * self.wy
    }

    #[inline(always)]
    pub fn step(&mut self, cx: f64, cy: f64, h: f64) {
        let Flight { x, y, wx, wy, .. } = *self;
        (self.x, self.y) = (x * x - y * y + cx, 2.0 * x * y + cy);
        (self.wx, self.wy) = (2.0 * (x * wx - y * wy) + h, 2.0 * (x * wy + y * wx));
        self.steps += 1;
    }
}

/// The shortcuts of one point.
#[derive(Clone, Copy)]
pub struct Shortcuts {
    /// The number of steps up to which turns have been looked for.
    pub longest: u32,
    c: Complex,
    items: [Shortcut; MOST],
    count: usize,
}

impl Shortcuts {
    // All fields are plain numbers.
    pub const NONE: Shortcuts = unsafe { core::mem::zeroed() };

    pub fn none(cx: f64, cy: f64, longest: u32) -> Shortcuts {
        Shortcuts { c: Complex { x: cx, y: cy }, longest, ..Shortcuts::NONE }
    }

    /// The longest shortcut of at most `most` steps from a point with |z|² = size.
    #[inline(always)]
    fn next(&self, size: f64, steepness: f64, most: u32) -> Option<&Shortcut> {
        let mut power = size;
        for _ in 0..4 {
            power *= power;
        }
        self.items[..self.count].iter().rev().find(|item| item.period <= most && item.strict * power <= steepness)
    }

    /// Adds the turn of `period` steps with these factors of the powers of w, and their
    /// derivatives by c. Longer ones have to come later.
    pub fn add(&mut self, period: u32, values: &[Complex; POWERS], by_c: &[Complex; POWERS]) {
        let mut by_w = [ZERO; POWERS];
        for power in 1..POWERS {
            by_w[power - 1] = values[power].scaled(power as f64);
        }
        // The powers left out are not expected to matter more than these two suggest.
        let sizes = values.map(Complex::size);
        let last = sizes[8].max(sizes[7] * sizes[7] / sizes[6]) * (2.0 / TURN_ERROR);
        self.items[self.count] = Shortcut {
            period,
            strict: last * last,
            magnified: sizes[1] * sizes[1],
            value: Polynomial::new(values),
            by_w: Polynomial::new(&by_w),
            by_c: Polynomial::new(by_c),
        };
        self.count += 1;
    }

    pub fn is_empty(&self) -> bool {
        self.count == 0
    }

    /// The |z|² from which on there is no shortcut for a certain derivative.
    pub fn reach(&self, steepness: f64) -> f64 {
        let widest = self.items[..self.count].iter().fold(0.0f64, |widest, item| widest.max(steepness / item.strict));
        widest.sqrt().sqrt().sqrt().sqrt()
    }

    /// Takes up to `most` turns, as long as the orbit stays close to 0. `lowest` is the squared
    /// derivative below which rounding errors show. Returns the number of turns, and whether
    /// the point has turned out to be too close to the boundary to have a color.
    pub fn follow(&self, flight: &mut Flight, h: f64, lowest: f64, rules: &Rules, most: u32) -> (u32, bool) {
        for turns in 0..most {
            let Some(shortcut) = self.next(flight.size(), flight.steepness(), rules.limit - flight.steps) else {
                return (turns, false);
            };
            let z = Complex { x: flight.x, y: flight.y };
            let first = z.times(Complex { x: flight.wx, y: flight.wy }).scaled(2.0);
            if first.x * first.x + first.y * first.y < lowest {
                return (turns, false);
            }
            let [value, by_w, by_c] = shortcut.after(z.times(z));
            let slope = by_w.times(first).plus(by_c.scaled(h));
            *flight = Flight { x: value.x, y: value.y, wx: slope.x, wy: slope.y, steps: flight.steps + shortcut.period };
            if flight.steepness() * shortcut.magnified > rules.roughest {
                return (turns + 1, true);
            }
        }
        (most, false)
    }

    /// The point `period` steps after another one, and its derivative by that one. `steepness`
    /// is the squared derivative of an orbit in the reach of the cycle.
    fn turn(&self, x: f64, y: f64, period: u32, steepness: f64) -> (f64, f64, f64, f64) {
        let near = self.reach(steepness);
        let (mut z, mut slope, mut steps) = (Complex { x, y }, Complex { x: 1.0, y: 0.0 }, 0);
        while steps < period {
            let first = z.times(slope).scaled(2.0);
            let w = z.times(z);
            let size = z.x * z.x + z.y * z.y;
            let shortcut = if size <= near { self.next(size, steepness, period - steps) } else { None };
            (z, slope, steps) = if let Some(shortcut) = shortcut {
                let [value, by_w, _] = shortcut.after(w);
                (value, by_w.times(first), steps + shortcut.period)
            } else {
                (w.plus(self.c), first, steps + 1)
            };
        }
        (z.x, z.y, slope.x, slope.y)
    }

    /// Newton's method for a cycle near a point.
    pub fn solve(&self, x: f64, y: f64, period: u32, largest: f64, steepness: f64) -> Option<Cycle> {
        solve_by(|x, y| self.turn(x, y, period, steepness), x, y, period, largest)
    }

    /// The attracting cycle near a point whose period divides `period`.
    pub fn attracting(&self, x: f64, y: f64, period: u32, steepness: f64) -> Option<Cycle> {
        let near = |x: f64, y: f64, period: u32| self.solve(x, y, period, 1.0, steepness);
        let cycle = near(x, y, period).filter(Cycle::is_attracting)?;
        // Shortcuts of different lengths have different errors.
        Some(shortest(cycle, 1e-3, |from, period| near(from.x, from.y, period)))
    }

    /// Looks for the attracting cycle that catches an orbit: its period is the number of steps
    /// after which the orbit comes back to the same point.
    pub fn find_cycle(&self, flight: &Flight) -> Option<Cycle> {
        let steepness = flight.steepness();
        let near = self.reach(steepness);
        let mut from = Complex { x: flight.x, y: flight.y };
        // A cycle passes over a point in the middle of a shortcut, but not over its start.
        if !self.is_empty() {
            for _ in 0..self.longest.min(flight.steps) {
                if from.x * from.x + from.y * from.y <= near {
                    break;
                }
                from = from.times(from).plus(self.c);
            }
        }
        let (mut z, mut steps, mut nearest, mut tries) = (from, 0, 1e-3, 0);
        while steps < flight.steps && tries < MOST_TRIES {
            let (w, size) = (z.times(z), z.x * z.x + z.y * z.y);
            let shortcut = if size <= near { self.next(size, steepness, u32::MAX) } else { None };
            (z, steps) = if let Some(shortcut) = shortcut {
                (shortcut.after(w)[0], steps + shortcut.period)
            } else {
                (w.plus(self.c), steps + 1)
            };
            let (dx, dy) = (z.x - from.x, z.y - from.y);
            let distance = dx * dx + dy * dy;
            if distance < nearest {
                nearest = 0.25 * distance;
                tries += 1;
                let cycle = self.attracting(z.x, z.y, steps, steepness);
                if cycle.is_some() {
                    return cycle;
                }
            }
            if !(distance < 64.0) {
                return None;
            }
        }
        None
    }
}
