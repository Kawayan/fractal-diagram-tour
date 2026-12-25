//! The distance of all points of a tile to the reference, as a polynomial of degree 4 in the
//! place u within the tile, |u| ≤ 1. The coefficients stay in vector registers: x and y hold
//! the real and imaginary parts, two terms at a time.

use core::arch::wasm32::*;

use crate::path::{Offset, Step};

#[derive(Clone, Copy)]
pub struct Polynomial {
    /// The constant term.
    pub x: f64,
    pub y: f64,
    /// The terms 1 and 2, and 3 and 4.
    x12: v128,
    y12: v128,
    x34: v128,
    y34: v128,
}

/// The sizes of the terms 1 to 4, a little too large.
pub struct Sizes {
    pub sum: f64,
    /// The terms from the fifth on that a step would add, for c = 1.
    pub lost: f64,
}

#[inline(always)]
fn first(v: v128) -> f64 {
    f64x2_extract_lane::<0>(v)
}

#[inline(always)]
fn second(v: v128) -> f64 {
    f64x2_extract_lane::<1>(v)
}

/// The second lane of a and the first of b.
#[inline(always)]
fn between(a: v128, b: v128) -> v128 {
    i64x2_shuffle::<1, 2>(a, b)
}

#[inline(always)]
fn combine(a: v128, b: v128, c: v128, d: v128) -> v128 {
    f64x2_add(f64x2_mul(a, b), f64x2_mul(c, d))
}

#[inline(always)]
fn combine_less(a: v128, b: v128, c: v128, d: v128) -> v128 {
    f64x2_sub(f64x2_mul(a, b), f64x2_mul(c, d))
}

impl Polynomial {
    /// The polynomial x + iy + r u.
    pub fn linear(x: f64, y: f64, r: f64) -> Polynomial {
        let zero = f64x2_splat(0.0);
        Polynomial { x, y, x12: f64x2(r, 0.0), y12: zero, x34: zero, y34: zero }
    }

    #[inline(always)]
    pub fn sizes(&self) -> Sizes {
        let n12 = f64x2_add(f64x2_abs(self.x12), f64x2_abs(self.y12));
        let n34 = f64x2_add(f64x2_abs(self.x34), f64x2_abs(self.y34));
        let (n1, n2, n3, n4) = (first(n12), second(n12), first(n34), second(n34));
        let low = n1 + n2 + n3;
        Sizes { sum: low + n4, lost: n4 * (2.0 * low + n4) + n3 * (2.0 * n2 + n3) }
    }

    /// How fast the polynomial changes with u, at most.
    #[inline(always)]
    pub fn steepness(&self) -> f64 {
        let n12 = f64x2_add(f64x2_abs(self.x12), f64x2_abs(self.y12));
        let n34 = f64x2_add(f64x2_abs(self.x34), f64x2_abs(self.y34));
        let sum = f64x2_add(f64x2_mul(n12, f64x2(1.0, 2.0)), f64x2_mul(n34, f64x2(3.0, 4.0)));
        first(sum) + second(sum)
    }

    pub fn largest(&self) -> f64 {
        self.x.abs().max(self.y.abs()).max(first(self.x12).abs()).max(first(self.y12).abs())
    }

    /// The linear term, which is the derivative at the center.
    pub fn slope(&self) -> (f64, f64) {
        (first(self.x12), first(self.y12))
    }

    #[inline(always)]
    pub fn scaled(&self, factor: f64) -> Polynomial {
        let f = f64x2_splat(factor);
        Polynomial {
            x: self.x * factor,
            y: self.y * factor,
            x12: f64x2_mul(self.x12, f),
            y12: f64x2_mul(self.y12, f),
            x34: f64x2_mul(self.x34, f),
            y34: f64x2_mul(self.y34, f),
        }
    }

    /// The polynomial after a step, and the factor by which that magnifies distances.
    /// UNIT promises that b and c are real, and that c is 1.
    #[inline(always)]
    pub fn after<const UNIT: bool>(&self, step: &Step, offset: &Offset) -> (Polynomial, f64) {
        let Polynomial { x, y, x12, y12, x34, y34 } = *self;
        let (sx, sy) = if UNIT { (x, y) } else { (step.cx * x - step.cy * y, step.cx * y + step.cy * x) };
        let (hx, hy) = (step.ax + sx, step.ay + sy);
        let (mx, my) = (hx + sx, hy + sy);
        let magnified = (mx * mx + my * my).sqrt();
        let (mx, my) = (f64x2_splat(mx), f64x2_splat(my));

        // The products of the terms: q2 = a1², q3 = 2 a1 a2 and q4 = 2 a1 a3 + a2².
        let zero = f64x2_splat(0.0);
        let (x1, y1) = (i64x2_shuffle::<0, 0>(x12, x12), i64x2_shuffle::<0, 0>(y12, y12));
        let (x23, y23) = (between(x12, x34), between(y12, y34));
        let (real, imaginary) = (combine_less(x1, x23, y1, y23), combine(x1, y23, y1, x23));
        let squares_x = combine_less(x12, x12, y12, y12);
        let squares_y = f64x2_mul(x12, y12);
        let squares_y = f64x2_add(squares_y, squares_y);
        let q12x = i64x2_shuffle::<0, 2>(zero, squares_x);
        let q12y = i64x2_shuffle::<0, 2>(zero, squares_y);
        let q34x = f64x2_add(f64x2_add(real, real), i64x2_shuffle::<0, 3>(zero, squares_x));
        let q34y = f64x2_add(f64x2_add(imaginary, imaginary), i64x2_shuffle::<0, 3>(zero, squares_y));
        let (q12x, q12y, q34x, q34y) = if UNIT {
            (q12x, q12y, q34x, q34y)
        } else {
            let (cx, cy) = (f64x2_splat(step.cx), f64x2_splat(step.cy));
            (
                combine_less(cx, q12x, cy, q12y),
                combine(cx, q12y, cy, q12x),
                combine_less(cx, q34x, cy, q34y),
                combine(cx, q34y, cy, q34x),
            )
        };
        let linear_x = f64x2_replace_lane::<0>(zero, step.bx * offset.r);
        let (added_x, added_y) = if UNIT {
            (step.bx * offset.x, step.bx * offset.y)
        } else {
            (step.bx * offset.x - step.by * offset.y, step.bx * offset.y + step.by * offset.x)
        };
        let mut next_y12 = f64x2_add(combine(mx, y12, my, x12), q12y);
        if !UNIT {
            next_y12 = f64x2_add(next_y12, f64x2_replace_lane::<0>(zero, step.by * offset.r));
        }
        let next = Polynomial {
            x: hx * x - hy * y + added_x,
            y: hx * y + hy * x + added_y,
            x12: f64x2_add(f64x2_add(combine_less(mx, x12, my, y12), q12x), linear_x),
            y12: next_y12,
            x34: f64x2_add(combine_less(mx, x34, my, y34), q34x),
            y34: f64x2_add(combine(mx, y34, my, x34), q34y),
        };
        (next, magnified)
    }

    /// The same with another constant term.
    #[inline(always)]
    pub fn moved_to(&self, x: f64, y: f64) -> Polynomial {
        Polynomial { x, y, ..*self }
    }

    /// The same polynomial on the quarter of the tile around (vx, vy).
    pub fn quarter(&self, vx: f64, vy: f64) -> Polynomial {
        let mut x = [self.x, first(self.x12), second(self.x12), first(self.x34), second(self.x34)];
        let mut y = [self.y, first(self.y12), second(self.y12), first(self.y34), second(self.y34)];
        let mut low = 0;
        while low < 4 {
            let mut k = 4;
            while k > low {
                k -= 1;
                let next = x[k] + x[k + 1] * vx - y[k + 1] * vy;
                y[k] += x[k + 1] * vy + y[k + 1] * vx;
                x[k] = next;
            }
            low += 1;
        }
        Polynomial {
            x: x[0],
            y: y[0],
            x12: f64x2(0.5 * x[1], 0.25 * x[2]),
            y12: f64x2(0.5 * y[1], 0.25 * y[2]),
            x34: f64x2(0.125 * x[3], 0.0625 * x[4]),
            y34: f64x2(0.125 * y[3], 0.0625 * y[4]),
        }
    }

    /// The values and derivatives at two places, as [x, y, x', y'].
    #[inline(always)]
    pub fn at(&self, ux: v128, uy: v128) -> [v128; 4] {
        let mut px = f64x2_splat(second(self.x34));
        let mut py = f64x2_splat(second(self.y34));
        let mut vx = px;
        let mut vy = py;
        macro_rules! term {
            ($x:expr, $y:expr, $last:expr) => {
                let next = f64x2_add(combine_less(px, ux, py, uy), f64x2_splat($x));
                py = f64x2_add(combine(px, uy, py, ux), f64x2_splat($y));
                px = next;
                if !$last {
                    let next = f64x2_add(combine_less(vx, ux, vy, uy), px);
                    vy = f64x2_add(combine(vx, uy, vy, ux), py);
                    vx = next;
                }
            };
        }
        term!(first(self.x34), first(self.y34), false);
        term!(second(self.x12), second(self.y12), false);
        term!(first(self.x12), first(self.y12), false);
        term!(self.x, self.y, true);
        [px, py, vx, vy]
    }
}
