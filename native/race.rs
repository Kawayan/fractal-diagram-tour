//! The innermost loop of the lanes. It runs until one of them needs attention.

use crate::points::Rules;
use crate::vector::Vector;

/// Steps between two looks at the orbits. Where a point has just left the circle, four more
/// steps still fit into single precision.
pub const STRIDE: u32 = 4;
pub const MOST_LANES: usize = 8;

pub struct Settings {
    /// The change of c from pixel to pixel.
    pub h: f64,
    /// A squared derivative below this shows rounding errors.
    pub lowest: f64,
    /// Whether attracting cycles may be found in plain doubles.
    pub searching: bool,
}

/// The numbers of a lane, by row. Rows 4 and 5 hold c.
pub const X: usize = 0;
pub const Y: usize = 1;
pub const WX: usize = 2;
pub const WY: usize = 3;
/// The largest squared derivative since the last test.
pub const PEAK: usize = 6;
/// The |z|² below which a shortcut may start.
pub const NEAR: usize = 7;
pub const ROWS: usize = 8;

/// z and its derivative after STRIDE steps, and the smallest |z|² before one of them.
#[inline(always)]
fn stride<V: Vector>(z: [V; 4], cx: V, cy: V, h: V) -> ([V; 4], V) {
    let [mut x, mut y, mut wx, mut wy] = z;
    let mut lowest = V::splat(f64::INFINITY);
    for _ in 0..STRIDE {
        let (two_x, two_y) = (x.add(x), y.add(y));
        let (xx, yy) = (x.mul(x), y.mul(y));
        lowest = lowest.min(xx.add(yy));
        (wx, wy) = (two_x.mul(wx).sub(two_y.mul(wy)).add(h), two_x.mul(wy).add(two_y.mul(wx)));
        (x, y) = (xx.sub(yy).add(cx), two_x.mul(y).add(cy));
    }
    ([x, y, wx, wy], lowest)
}

/// Lets the lanes run until one of them needs attention, or until the clock reaches `stop`.
/// Returns z at the beginning of the last stride, and one bit for each lane that has to be
/// looked at: because its orbit ends, and because it comes close to 0. Without SHORT, no lane
/// has shortcuts.
#[inline(always)]
pub fn race<V: Vector, const SHORT: bool>(
    rows: &mut [[V::Number; MOST_LANES]; ROWS],
    rules: &Rules,
    settings: &Settings,
    alive: u32,
    clock: &mut u32,
    stop: u32,
) -> ([[V::Number; MOST_LANES]; 4], u32, u32) {
    let half = V::LANES;
    let both = |row: usize| [V::load(&rows[row][..half]), V::load(&rows[row][half..])];
    let [x, y, wx, wy, cx, cy, mut peak, near] = core::array::from_fn(both);
    let mut z = [0, 1].map(|side| [x[side], y[side], wx[side], wy[side]]);
    let (bounded, roughest) = (V::splat(rules.bounded), V::splat(rules.roughest));
    let (lowest, h) = (V::splat(settings.lowest), V::splat(settings.h));
    let mut before;
    let (ended, close) = loop {
        before = z;
        let (mut calm, mut close) = (0, 0);
        for side in 0..2 {
            let (next, nearest) = stride(z[side], cx[side], cy[side], h);
            let [x, y, wx, wy] = next;
            let size = x.mul(x).add(y.mul(y));
            let steep = wx.mul(wx).add(wy.mul(wy));
            peak[side] = peak[side].max(steep);
            calm |= (size.within(bounded) & steep.within(roughest) & lowest.within(steep)) << (side * half);
            if SHORT {
                close |= nearest.within(near[side]) << (side * half);
            }
            z[side] = next;
        }
        *clock += STRIDE;
        let (ended, close) = (!calm & alive, close & alive);
        if ended | close != 0 || *clock >= stop {
            break (ended, close);
        }
    };
    let mut start = [[V::number(0.0); MOST_LANES]; 4];
    for side in 0..2 {
        let lanes = side * half..(side + 1) * half;
        for row in 0..4 {
            z[side][row].store(&mut rows[row][lanes.clone()]);
            before[side][row].store(&mut start[row][lanes.clone()]);
        }
        peak[side].store(&mut rows[PEAK][lanes]);
    }
    (start, ended, close)
}
