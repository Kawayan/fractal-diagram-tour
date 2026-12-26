//! The orbit that the points of a deep picture follow, and its skips. This is the same
//! table as in src/rendering/raster/orbit-skips.js, where the mathematics is explained.

pub const FIRST_SKIP: u32 = 3;
const CLOSENESS: f64 = 1.0 / 16384.0; // 2^-14
const STEEPEST: f64 = 3.121_748_550_315_992_3e144; // 2^480
const NEGLECTED: f64 = 1.490_116_119_384_765_6e-8; // 2^-26

/// 2^exponent, or 0 far below the smallest double.
#[inline(always)]
pub fn power_of_two(exponent: i32) -> f64 {
    if exponent < -1022 {
        if exponent < -1074 {
            return 0.0;
        }
        return f64::from_bits(1u64 << (exponent + 1074));
    }
    f64::from_bits(((exponent.min(1023) + 1023) as u64) << 52)
}

#[inline(always)]
pub fn length_of(x: f64, y: f64) -> f64 {
    (x * x + y * y).sqrt()
}

/// d ↦ a d + b e + c d² over some steps of the orbit, for distances d up to `reach`.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Skip {
    pub ax: f64,
    pub ay: f64,
    pub bx: f64,
    pub by: f64,
    pub cx: f64,
    pub cy: f64,
    pub reach: f64,
}

/// A point of the orbit that is close to 0, with an exponent of its own.
#[derive(Clone, Copy)]
#[repr(C)]
pub struct Small {
    pub index: f64,
    pub x: f64,
    pub y: f64,
    pub exponent: f64,
}

#[derive(Clone, Copy)]
pub struct Orbit {
    pub re: *const f64,
    pub im: *const f64,
    pub length: u32,
    /// The index at which the orbit escapes, or the largest number.
    pub end: u32,
    /// The indices at which the orbit comes closer to 0 than ever before.
    pub records: *const f64,
    pub record_count: u32,
    pub small: *const Small,
    pub small_count: u32,
    pub table: *mut Skip,
    pub starts: [u32; 28],
    pub counts: [u32; 28],
    pub levels: u32,
    /// The largest reach of all skips.
    pub largest: f64,
}

impl Orbit {
    #[inline(always)]
    pub fn at(&self, index: u32) -> (f64, f64) {
        unsafe { (*self.re.add(index as usize), *self.im.add(index as usize)) }
    }

    /// The entry of a point that is close to 0. There are few, so a plain search does.
    #[inline(never)]
    pub fn small_at(&self, index: u32) -> Option<Small> {
        for place in 0..self.small_count as usize {
            let small = unsafe { *self.small.add(place) };
            if small.index == f64::from(index) {
                return Some(small);
            }
        }
        None
    }

    /// The longest skip from an index for distances up to `distance` over at most `most`
    /// steps, as the skip and the number of its steps.
    #[inline(always)]
    pub fn skip(&self, index: u32, distance: f64, most: u32) -> Option<(&Skip, u32)> {
        let place = index.wrapping_sub(1);
        if place & ((1 << FIRST_SKIP) - 1) != 0 || !(distance < self.largest) || index == 0 {
            return None;
        }
        let mut found = None;
        let mut k = FIRST_SKIP;
        while k < self.levels && place & ((1 << k) - 1) == 0 && 1 << k <= most {
            let nth = place >> k;
            if nth >= self.counts[k as usize] {
                break;
            }
            let skip = unsafe { &*self.table.add((self.starts[k as usize] + nth) as usize) };
            if !(distance < skip.reach) {
                break;
            }
            found = Some((skip, 1 << k));
            k += 1;
        }
        found
    }

    /// Fills the table of skips. `largest_c` is the largest |e| in the picture.
    pub fn prepare_skips(&mut self, largest_c: f64) {
        let steps = self.length.saturating_sub(2);
        let mut size = 0;
        let mut k = FIRST_SKIP;
        while steps >> k > 0 {
            self.starts[k as usize] = size;
            self.counts[k as usize] = steps >> k;
            size += steps >> k;
            k += 1;
        }
        self.levels = k;
        self.largest = 0.0;
        if k == FIRST_SKIP {
            return;
        }
        for j in 0..self.counts[FIRST_SKIP as usize] {
            let first = 1 + (j << FIRST_SKIP);
            let mut skip = self.single(first);
            for index in first + 1..first + (1 << FIRST_SKIP) {
                skip = append(&skip, &self.single(index), largest_c);
            }
            self.store(self.starts[FIRST_SKIP as usize] + j, skip);
        }
        for level in FIRST_SKIP + 1..self.levels {
            for j in 0..self.counts[level as usize] {
                let from = (self.starts[level as usize - 1] + 2 * j) as usize;
                let (first, second) = unsafe { (*self.table.add(from), *self.table.add(from + 1)) };
                let skip = if first.reach > 0.0 { append(&first, &second, largest_c) } else { first };
                self.store(self.starts[level as usize] + j, skip);
            }
        }
    }

    fn single(&self, index: u32) -> Skip {
        let (x, y) = self.at(index);
        let (ax, ay) = (2.0 * x, 2.0 * y);
        Skip { ax, ay, bx: 1.0, by: 0.0, cx: 1.0, cy: 0.0, reach: CLOSENESS * length_of(ax, ay) }
    }

    fn store(&mut self, at: u32, skip: Skip) {
        unsafe { *self.table.add(at as usize) = skip };
        if skip.reach > self.largest {
            self.largest = skip.reach;
        }
    }
}

/// The skip over the steps of two others.
fn append(first: &Skip, second: &Skip, largest_c: f64) -> Skip {
    let (a, b) = (length_of(first.ax, first.ay), length_of(first.bx, first.by));
    let mut reach = first.reach.min(((second.reach - b * largest_c) / a).max(0.0));
    if length_of(second.cx, second.cy) * b * largest_c > NEGLECTED * length_of(second.ax, second.ay) {
        reach = 0.0;
    }
    let (aax, aay) = (first.ax * first.ax - first.ay * first.ay, 2.0 * first.ax * first.ay);
    let joined = Skip {
        ax: second.ax * first.ax - second.ay * first.ay,
        ay: second.ax * first.ay + second.ay * first.ax,
        bx: second.ax * first.bx - second.ay * first.by + second.bx,
        by: second.ax * first.by + second.ay * first.bx + second.by,
        cx: second.ax * first.cx - second.ay * first.cy + second.cx * aax - second.cy * aay,
        cy: second.ax * first.cy + second.ay * first.cx + second.cx * aay + second.cy * aax,
        reach,
    };
    if !(length_of(joined.ax, joined.ay) + length_of(joined.bx, joined.by) < STEEPEST) {
        return Skip { reach: 0.0, ..joined };
    }
    joined
}
