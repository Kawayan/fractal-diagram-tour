//! Vector registers of single or double precision behind one interface.

use core::arch::wasm32::*;

pub trait Vector: Copy {
    const LANES: usize;
    type Number: Copy;
    fn number(value: f64) -> Self::Number;
    fn value(number: Self::Number) -> f64;
    fn splat(value: f64) -> Self;
    fn load(from: &[Self::Number]) -> Self;
    fn store(self, to: &mut [Self::Number]);
    fn add(self, other: Self) -> Self;
    fn sub(self, other: Self) -> Self;
    fn mul(self, other: Self) -> Self;
    fn max(self, other: Self) -> Self;
    fn min(self, other: Self) -> Self;
    /// One bit for each lane where self ≤ other. A lane without a number has none.
    fn within(self, other: Self) -> u32;
}

macro_rules! vector {
    ($name:ident, $number:ty, $lanes:expr, $splat:ident, $add:ident, $sub:ident, $mul:ident, $max:ident, $min:ident, $le:ident, $bits:ident) => {
        #[derive(Clone, Copy)]
        pub struct $name(v128);

        impl Vector for $name {
            const LANES: usize = $lanes;
            type Number = $number;
            #[inline(always)]
            fn number(value: f64) -> $number {
                value as $number
            }
            #[inline(always)]
            fn value(number: $number) -> f64 {
                number as f64
            }
            #[inline(always)]
            fn splat(value: f64) -> Self {
                $name($splat(value as $number))
            }
            #[inline(always)]
            fn load(from: &[$number]) -> Self {
                debug_assert!(from.len() >= $lanes);
                $name(unsafe { v128_load(from.as_ptr().cast()) })
            }
            #[inline(always)]
            fn store(self, to: &mut [$number]) {
                debug_assert!(to.len() >= $lanes);
                unsafe { v128_store(to.as_mut_ptr().cast(), self.0) }
            }
            #[inline(always)]
            fn add(self, other: Self) -> Self {
                $name($add(self.0, other.0))
            }
            #[inline(always)]
            fn sub(self, other: Self) -> Self {
                $name($sub(self.0, other.0))
            }
            #[inline(always)]
            fn mul(self, other: Self) -> Self {
                $name($mul(self.0, other.0))
            }
            #[inline(always)]
            fn max(self, other: Self) -> Self {
                $name($max(self.0, other.0))
            }
            #[inline(always)]
            fn min(self, other: Self) -> Self {
                $name($min(self.0, other.0))
            }
            #[inline(always)]
            fn within(self, other: Self) -> u32 {
                u32::from($bits($le(self.0, other.0)))
            }
        }
    };
}

vector!(Single, f32, 4, f32x4_splat, f32x4_add, f32x4_sub, f32x4_mul, f32x4_pmax, f32x4_pmin, f32x4_le, i32x4_bitmask);
vector!(Double, f64, 2, f64x2_splat, f64x2_add, f64x2_sub, f64x2_mul, f64x2_pmax, f64x2_pmin, f64x2_le, i64x2_bitmask);

/// The binary logarithms of two positive doubles, exact to about 14 digits.
#[inline(always)]
pub fn log2(v: v128) -> v128 {
    // The exponent as a double: its bits below those of 2^52.
    let bias = f64x2_splat(4_503_599_627_370_496.0 + 1023.0);
    let exponent = f64x2_sub(v128_or(u64x2_shr(v, 52), f64x2_splat(4_503_599_627_370_496.0)), bias);
    let fraction = v128_and(v, i64x2_splat(0x000f_ffff_ffff_ffff));
    let mantissa = v128_or(fraction, f64x2_splat(1.0));
    // Between √½ and √2 the series of the logarithm converges fast.
    let high = f64x2_gt(mantissa, f64x2_splat(core::f64::consts::SQRT_2));
    let mantissa = f64x2_mul(mantissa, v128_bitselect(f64x2_splat(0.5), f64x2_splat(1.0), high));
    let exponent = f64x2_add(exponent, v128_and(high, f64x2_splat(1.0)));
    let one = f64x2_splat(1.0);
    let s = f64x2_div(f64x2_sub(mantissa, one), f64x2_add(mantissa, one));
    let square = f64x2_mul(s, s);
    let mut sum = f64x2_splat(1.0 / 17.0);
    for divisor in [15.0, 13.0, 11.0, 9.0, 7.0, 5.0, 3.0, 1.0] {
        sum = f64x2_add(f64x2_mul(sum, square), f64x2_splat(1.0 / divisor));
    }
    f64x2_add(exponent, f64x2_mul(f64x2_mul(s, sum), f64x2_splat(2.0 * core::f64::consts::LOG2_E)))
}
