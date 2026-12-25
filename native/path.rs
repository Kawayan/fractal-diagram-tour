//! An orbit followed by its distance d to a reference orbit: with z = Z + d and c = C + e,
//! one step is d ↦ 2 Z d + d² + e. Where z comes closer to 0 than to the reference, the
//! orbit continues at the beginning of the orbit of 0, so that no digits are lost there.

use crate::orbit::{power_of_two, Orbit};

/// Distances below 2^TINY get an exponent of their own.
pub const TINY: i32 = -400;
pub const TINY_SIZE: f64 = 3.872_591_914_849_318e-121; // 2^-400
/// An exponent below all others, for exact zeros.
const NOTHING: i32 = -1 << 24;

/// The orbits of a picture. Of the Mandelbrot set, both are the same.
pub struct References {
    pub main: Orbit,
    pub critical: Orbit,
    /// Whether the reference is 0 for c = 0, which stays 0: d is the point itself then.
    pub plain: bool,
    /// Offsets of c are multiples of 2^depth.
    pub depth: i32,
}

impl References {
    #[inline(always)]
    pub fn of(&self, critical: bool) -> &Orbit {
        if critical { &self.critical } else { &self.main }
    }
}

/// How far an orbit has come along its reference. Distances are multiples of 2^exponent.
#[derive(Clone, Copy)]
pub struct Walk {
    pub exponent: i32,
    pub critical: bool,
    pub index: u32,
    pub steps: u32,
    /// How many closest returns to 0 of the reference lie behind.
    pub record: u32,
}

/// d ↦ a d + b e + c d², for a certain exponent of d.
#[derive(Clone, Copy)]
pub struct Step {
    pub ax: f64,
    pub ay: f64,
    pub bx: f64,
    pub by: f64,
    pub cx: f64,
    pub cy: f64,
    pub length: u32,
}

impl Walk {
    #[inline(always)]
    pub fn scale(&self) -> f64 {
        if self.exponent == 0 { 1.0 } else { power_of_two(self.exponent) }
    }

    /// Continues at the beginning of the orbit of 0.
    #[inline(always)]
    pub fn restart(&mut self) {
        self.critical = true;
        self.index = 0;
        self.record = u32::MAX;
    }

    /// Whether the orbit has to continue at the beginning of the orbit of 0: where z is
    /// closer to 0 than to the reference, or the reference ends.
    #[inline(always)]
    pub fn is_lost(&self, references: &References, size: f64, distance: f64) -> bool {
        self.exponent == 0 && (size < distance || self.index == references.of(self.critical).end)
    }

    /// The factor that brings a largest coefficient near 1, or back to plain doubles once it
    /// is large enough, or nothing if it is in the right range.
    #[inline(always)]
    pub fn rescaling(&mut self, largest: f64) -> Option<f64> {
        let fine = if self.exponent == 0 { !(largest < TINY_SIZE) } else { (1e-60..=1e60).contains(&largest) };
        if fine || !(largest > 0.0) || !largest.is_finite() {
            return None;
        }
        let exponent = ((largest.to_bits() >> 52) & 2047) as i32 - 1023;
        let next = if self.exponent + exponent > TINY { 0 } else { self.exponent + exponent };
        let factor = power_of_two(self.exponent - next);
        self.exponent = next;
        Some(factor)
    }

    /// Whether the present reference point is so close to 0 that the step needs exponents.
    #[inline(always)]
    pub fn is_near_zero(&self, zx: f64, zy: f64) -> bool {
        self.exponent != 0 && zx.abs() + zy.abs() < TINY_SIZE
    }

    /// The next step, or a skip over at most `most` steps, for distances up to `distance`
    /// times 2^exponent. (zx, zy) is the present reference point.
    #[inline(always)]
    pub fn next(&self, references: &References, zx: f64, zy: f64, distance: f64, most: u32) -> Step {
        let (scale, unit) = if self.exponent == 0 {
            (1.0, power_of_two(references.depth))
        } else {
            (power_of_two(self.exponent), power_of_two(references.depth - self.exponent))
        };
        if let Some((skip, length)) = references.of(self.critical).skip(self.index, distance * scale, most) {
            return Step {
                ax: skip.ax,
                ay: skip.ay,
                bx: skip.bx * unit,
                by: skip.by * unit,
                cx: skip.cx * scale,
                cy: skip.cy * scale,
                length,
            };
        }
        Step { ax: 2.0 * zx, ay: 2.0 * zy, bx: unit, by: 0.0, cx: scale, cy: 0.0, length: 1 }
    }

    /// The present reference point with an exponent of its own.
    pub fn small(&self, references: &References) -> (f64, f64, i32) {
        let orbit = references.of(self.critical);
        let (zx, zy) = orbit.at(self.index);
        if zx.abs() + zy.abs() >= TINY_SIZE {
            return (zx, zy, 0);
        }
        orbit.small_at(self.index).map_or((0.0, 0.0, NOTHING), |small| (small.x, small.y, small.exponent as i32))
    }

    /// The step near 0, where the squares of the distances count although they are tiny. It
    /// leads to another exponent. (x, y) is the distance, `moving` tells whether c has an
    /// offset. Returns the distance after a return to the orbit of 0, and the step.
    #[inline(never)]
    pub fn near_zero(&mut self, references: &References, x: f64, y: f64, moving: bool) -> (f64, f64, Step) {
        let (mut zx, mut zy, mut exponent) = self.small(references);
        let s = self.exponent;
        let factor = power_of_two((exponent - s).min(1000));
        let (px, py) = (zx * factor + x, zy * factor + y);
        let (mut dx, mut dy) = (x, y);
        if px * px + py * py < x * x + y * y {
            (dx, dy) = (px, py);
            (zx, zy, exponent) = (0.0, 0.0, NOTHING);
            self.restart();
        }
        let constant = if moving { references.depth } else { NOTHING };
        let next = (exponent + s + 1).max(2 * s).max(constant);
        let linear = power_of_two(exponent + s + 1 - next);
        self.exponent = next;
        let step = Step {
            ax: zx * linear,
            ay: zy * linear,
            bx: power_of_two(constant - next),
            by: 0.0,
            cx: power_of_two(2 * s - next),
            cy: 0.0,
            length: 1,
        };
        (dx, dy, step)
    }

    #[inline(always)]
    pub fn advance(&mut self, length: u32) {
        self.steps += length;
        self.index += length;
    }

    /// z = Z + d with an exponent of its own, for points very close to 0.
    pub fn point(&self, references: &References, x: f64, y: f64) -> (f64, f64, i32) {
        if references.plain {
            return (x, y, 0);
        }
        let (zx, zy, exponent) = self.small(references);
        if zx == 0.0 && zy == 0.0 {
            return (x, y, self.exponent);
        }
        let common = exponent.max(self.exponent);
        let (p, q) = (power_of_two(exponent - common), power_of_two(self.exponent - common));
        (p * zx + q * x, p * zy + q * y, common)
    }
}

/// A single point: its distance to the reference, and the derivative v of its orbit, by the
/// column of the pixel or by the starting point.
#[derive(Clone, Copy)]
pub struct Path {
    pub x: f64,
    pub y: f64,
    pub vx: f64,
    pub vy: f64,
    pub walk: Walk,
}

/// The offset of the point's c from the reference, and its change with the column.
#[derive(Clone, Copy)]
pub struct Offset {
    pub x: f64,
    pub y: f64,
    pub r: f64,
}

impl Path {
    /// The present point z.
    #[inline(always)]
    pub fn point(&self, references: &References) -> (f64, f64) {
        if references.plain {
            return (self.x, self.y);
        }
        let (zx, zy) = references.of(self.walk.critical).at(self.walk.index);
        let scale = self.walk.scale();
        (zx + scale * self.x, zy + scale * self.y)
    }

    #[inline(always)]
    pub fn rescale(&mut self) {
        let largest = self.x.abs().max(self.y.abs()).max(self.vx.abs()).max(self.vy.abs());
        if let Some(factor) = self.walk.rescaling(largest) {
            self.x *= factor;
            self.y *= factor;
            self.vx *= factor;
            self.vy *= factor;
        }
    }

    /// Continues at the orbit of 0 where that is closer. (zx, zy) is the present point.
    #[inline(always)]
    pub fn rebase(&mut self, references: &References, zx: f64, zy: f64) {
        if self.walk.is_lost(references, zx * zx + zy * zy, self.x * self.x + self.y * self.y) {
            (self.x, self.y) = (zx, zy);
            self.walk.restart();
            self.rescale();
        }
    }

    /// One step or skip, not beyond `until`. Returns its length.
    #[inline(always)]
    pub fn advance(&mut self, references: &References, offset: &Offset, moving: bool, until: u32) -> u32 {
        let (zx, zy) = references.of(self.walk.critical).at(self.walk.index);
        let step = if self.walk.is_near_zero(zx, zy) {
            let (x, y, step) = self.walk.near_zero(references, self.x, self.y, moving);
            (self.x, self.y) = (x, y);
            step
        } else {
            let distance = (self.x * self.x + self.y * self.y).sqrt();
            self.walk.next(references, zx, zy, distance, until - self.walk.steps)
        };
        let (sx, sy) = (step.cx * self.x - step.cy * self.y, step.cx * self.y + step.cy * self.x);
        let (hx, hy) = (step.ax + sx, step.ay + sy);
        let (mx, my) = (hx + sx, hy + sy);
        let next = mx * self.vx - my * self.vy + step.bx * offset.r;
        self.vy = mx * self.vy + my * self.vx + step.by * offset.r;
        self.vx = next;
        let next = hx * self.x - hy * self.y + step.bx * offset.x - step.by * offset.y;
        self.y = hx * self.y + hy * self.x + step.bx * offset.y + step.by * offset.x;
        self.x = next;
        self.walk.advance(step.length);
        self.rescale();
        step.length
    }
}
