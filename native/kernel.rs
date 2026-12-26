//! Takes the points of a batch through the tiles they lie in, and then each to its end.

use core::arch::wasm32::*;

use crate::batch::{Batch, Runner, BATCH};
use crate::cycles::{find, solve, Cycle};
use crate::lanes;
use crate::orbit::power_of_two;
use crate::path::{Offset, Path, References};
use crate::points::{follow as follow_point, End, Rules, Search, INSIDE, UNDECIDED};
use crate::race::Settings;
use crate::settings;
use crate::tiles::{divide, grow, plant, Kind, Place, Plane, Tile, LEAF, LEVELS};
use crate::turns::TurnCache;

/// Tiles of the row in work and of the one before are kept, for pictures up to this width.
const KEPT: [usize; LEVELS] = [1024, 512, 256, 128];
const KEPT_TOTAL: usize = 2 * (1024 + 512 + 256 + 128);

/// Squared derivatives per pixel from which on single and double precision will do, and
/// below which they no longer do: 2^-10 and 2^-13, 2^-36 and 2^-40. An error of one rounding
/// is a two-thousandth of a pixel then.
const FAST: f64 = 9.536_743_164_062_5e-7;
const FAST_LOWEST: f64 = 1.490_116_119_384_765_6e-8;
const WIDE: f64 = 2.117_582_368_135_750_7e-22;
const WIDE_LOWEST: f64 = 8.271_806_125_530_277e-25;
/// Attracting cycles of points show in plain doubles while pixels are larger than this.
const SMALLEST_SEARCH: f64 = 9.094_947_017_729_282e-13; // 2^-40
/// Cycles of such periods are found faster with shortcuts than along the reference.
const LONG_PERIOD: u32 = 32;

pub struct Kernel {
    pub settings: [f64; settings::COUNT],
    pub batch: Batch,
    /// Points that have followed the reference, up to where they left it.
    paths: [Path; BATCH],
    searches: [Search; BATCH],
    has_path: [bool; BATCH],
    picture: u32,
    references: References,
    rules: Rules,
    plane: Plane,
    /// c of the reference in plain doubles.
    base: (f64, f64),
    tiles: [Tile; KEPT_TOTAL],
    turns: TurnCache,
}

const fn first_of(level: usize) -> usize {
    let (mut at, mut place) = (0, 0);
    while place < level {
        at += 2 * KEPT[place];
        place += 1;
    }
    at
}

fn leaf_of(column: f64, row: f64) -> (i32, i32) {
    (((column + 0.5) / f64::from(LEAF)).floor() as i32, ((row + 0.5) / f64::from(LEAF)).floor() as i32)
}

impl Kernel {
    /// Starts a picture with the present settings.
    pub fn begin(&mut self) {
        self.picture = self.picture.wrapping_add(1).max(1);
        self.turns.picture = self.picture;
        settings::read(&self.settings, &mut self.rules, &mut self.plane, &mut self.base, &mut self.references);
    }

    /// The place in `tiles` of a tile that has taken its steps.
    fn tile(&mut self, level: usize, column: i32, row: i32) -> usize {
        let kept = KEPT[level];
        let slot = first_of(level) + (row & 1) as usize * kept + (column as usize & (kept - 1));
        let tile = &self.tiles[slot];
        if tile.picture == self.picture && tile.column == column && tile.row == row {
            return slot;
        }
        let place = Place::of(level, column, row);
        let offset = place.offset(&self.plane);
        self.tiles[slot] = if level + 1 < LEVELS {
            let whole = self.tile(level + 1, column >> 1, row >> 1);
            divide(&self.tiles[whole], column, row)
        } else {
            plant(&self.references, &self.rules, self.picture, column, row, &offset)
        };
        let tile = &mut self.tiles[slot];
        if self.references.plain {
            grow::<true>(&self.references, &self.rules, tile, &offset, level);
        } else {
            grow::<false>(&self.references, &self.rules, tile, &offset, level);
        }
        slot
    }

    fn offset_of(&self, point: usize) -> Offset {
        Offset {
            x: self.plane.left + self.batch.columns[point] * self.plane.step,
            y: self.plane.top - self.batch.rows[point] * self.plane.step,
            r: self.plane.step,
        }
    }

    /// The unit of offsets.
    fn unit(&self) -> f64 {
        power_of_two(self.references.depth)
    }

    /// The c at an offset from the reference, as exact as plain doubles are.
    fn c_at(&self, offset: &Offset) -> (f64, f64) {
        (self.base.0 + self.unit() * offset.x, self.base.1 + self.unit() * offset.y)
    }

    /// Starts the points from one place of the batch to another, which lie in the same leaf.
    fn launch(&mut self, from: usize, to: usize, column: i32, row: i32) {
        let slot = self.tile(0, column, row);
        let place = Place::of(0, column, row);
        let shrink = 1.0 / place.radius;
        let tile = &self.tiles[slot];
        match tile.kind {
            Kind::Undecided => {
                self.batch.fates[from..to].fill(UNDECIDED);
                return;
            }
            Kind::Inside => {
                for point in from..to {
                    let ux = (self.batch.columns[point] - place.column) * shrink;
                    let uy = (place.row - self.batch.rows[point]) * shrink;
                    let [lx, ly, dx, dy] = tile.multiplier(ux, uy).unwrap_or([0.0; 4]);
                    self.batch.fates[point] = INSIDE;
                    self.batch.values[point] = [lx, ly, dx * shrink, dy * shrink];
                }
                return;
            }
            Kind::Open => {}
        }
        let (distance, walk, hint) = (tile.distance, tile.walk, tile.hint);
        for first in (from..to).step_by(2) {
            let pair = [first, (first + 1).min(to - 1)];
            let [column0, column1] = pair.map(|point| (self.batch.columns[point] - place.column) * shrink);
            let [row0, row1] = pair.map(|point| (place.row - self.batch.rows[point]) * shrink);
            let [x, y, vx, vy] = distance.at(f64x2(column0, column1), f64x2(row0, row1));
            let (vx, vy) = (f64x2_mul(vx, f64x2_splat(shrink)), f64x2_mul(vy, f64x2_splat(shrink)));
            macro_rules! start {
                ($lane:literal) => {
                    let path = Path {
                        x: f64x2_extract_lane::<$lane>(x),
                        y: f64x2_extract_lane::<$lane>(y),
                        vx: f64x2_extract_lane::<$lane>(vx),
                        vy: f64x2_extract_lane::<$lane>(vy),
                        walk,
                    };
                    let point = pair[$lane];
                    if hint.is_none() || !self.is_caught(point, slot) {
                        self.leave(point, &path);
                    }
                };
            }
            start!(0);
            if pair[1] != pair[0] {
                start!(1);
            }
        }
    }

    /// Whether the cycle that may attract points of the leaf attracts this one.
    #[inline(never)]
    fn is_caught(&mut self, point: usize, slot: usize) -> bool {
        let offset = self.offset_of(point);
        let Some(Cycle { x, y, exponent, period, .. }) = self.tiles[slot].hint.map(|hint| hint.cycle) else {
            return false;
        };
        let h = offset.r * self.unit();
        if period >= LONG_PERIOD && exponent == 0 && h > SMALLEST_SEARCH {
            let (cx, cy) = self.c_at(&offset);
            let (column, row) = (self.batch.columns[point], self.batch.rows[point]);
            let cycle = self.turns.at(column, row, cx, cy, h, period).attracting(x, y, period, h * h);
            if let Some(cycle) = &cycle {
                let runner = Runner { x, y, wx: 0.0, wy: 0.0, cx, cy, steps: 0, point: point as u32 };
                lanes::catch(&mut self.batch, &mut self.turns, &runner, cycle, h * h, h, period);
            }
            return cycle.is_some();
        }
        match find(&self.references, offset.x, offset.y, (x, y, exponent), period, 1.0) {
            Some(cycle) if cycle.is_attracting() => {
                self.attract(point, &offset, &cycle);
                true
            }
            _ => false,
        }
    }

    fn attract(&mut self, point: usize, offset: &Offset, cycle: &Cycle) {
        let start = (cycle.x, cycle.y, cycle.exponent);
        let next = solve(&self.references, offset.x + offset.r, offset.y, start, cycle.period, 4.0);
        self.batch.attract(point, cycle, next);
    }

    /// Lets a point go on in the precision that it needs.
    #[inline(always)]
    fn leave(&mut self, point: usize, path: &Path) {
        let steep = path.vx * path.vx + path.vy * path.vy;
        if !self.references.plain && (path.walk.exponent != 0 || steep < WIDE) {
            self.follow_reference(point, 0);
        } else {
            self.run(point, path, steep);
        }
    }

    /// The point as its leaf leaves it.
    fn start_of(&mut self, point: usize) -> (Path, Search) {
        let (column, row) = (self.batch.columns[point], self.batch.rows[point]);
        let leaf = leaf_of(column, row);
        let slot = self.tile(0, leaf.0, leaf.1);
        let place = Place::of(0, leaf.0, leaf.1);
        let tile = &self.tiles[slot];
        let shrink = 1.0 / place.radius;
        let (ux, uy) = ((column - place.column) * shrink, (place.row - row) * shrink);
        let [x, y, vx, vy] = tile.distance.at(f64x2_splat(ux), f64x2_splat(uy)).map(|v| f64x2_extract_lane::<0>(v));
        let path = Path { x, y, vx: vx * shrink, vy: vy * shrink, walk: tile.walk };
        (path, Search { mark: f64::NEG_INFINITY, ..tile.search })
    }

    #[inline(always)]
    fn run(&mut self, point: usize, path: &Path, steep: f64) {
        let (x, y) = path.point(&self.references);
        let (cx, cy) = self.rules.julia.unwrap_or_else(|| self.c_at(&self.offset_of(point)));
        let Path { vx: wx, vy: wy, .. } = *path;
        let runner = Runner { x, y, wx, wy, cx, cy, steps: path.walk.steps, point: point as u32 };
        if !(x * x + y * y <= self.rules.bounded) {
            self.batch.escape(runner);
            return;
        }
        if steep >= FAST && self.rules.bounded < 100.0 {
            self.batch.fast.push(runner);
        } else {
            self.batch.wide.push(runner);
        }
    }

    /// Follows a point along the reference for more than `least` steps in all, and until it
    /// can go on in plain doubles.
    #[inline(never)]
    fn follow_reference(&mut self, point: usize, least: u32) {
        let mut offset = self.offset_of(point);
        if self.rules.julia.is_some() {
            offset = Offset { x: 0.0, y: 0.0, r: 0.0 };
        }
        if !self.has_path[point] {
            self.has_path[point] = true;
            (self.paths[point], self.searches[point]) = self.start_of(point);
        }
        let (path, search) = (&mut self.paths[point], &mut self.searches[point]);
        match follow_point(&self.references, &self.rules, path, &offset, search, WIDE * 1024.0, least) {
            End::Dense => self.batch.crowd(point, path.walk.steps),
            End::Undecided => self.batch.fates[point] = UNDECIDED,
            End::Inside(Some(cycle)) => self.attract(point, &offset, &cycle),
            End::Inside(None) => {
                self.batch.fates[point] = INSIDE;
                self.batch.values[point] = [0.0; 4];
            }
            End::Escaped => {
                let mut path = *path;
                let scale = path.walk.scale();
                (path.vx, path.vy) = (path.vx * scale, path.vy * scale);
                self.run(point, &path, 1.0);
            }
            End::Steady => {
                let path = *path;
                self.run(point, &path, path.vx * path.vx + path.vy * path.vy);
            }
        }
    }

    /// Follows the first `count` points of the batch and writes their fates and values.
    pub fn follow(&mut self, count: usize) {
        self.batch.clear();
        self.has_path[..count].fill(false);
        let mut from = 0;
        while from < count {
            let leaf = leaf_of(self.batch.columns[from], self.batch.rows[from]);
            let mut to = from + 1;
            while to < count && leaf_of(self.batch.columns[to], self.batch.rows[to]) == leaf {
                to += 1;
            }
            self.launch(from, to, leaf.0, leaf.1);
            from = to;
        }

        let h = if self.rules.julia.is_some() { 0.0 } else { self.plane.step * self.unit() };
        let searching = self.rules.julia.is_none() && h > SMALLEST_SEARCH;
        // Without a reference there is nothing more exact than doubles.
        let wide_lowest = if self.references.plain && self.rules.trap.is_none() { 0.0 } else { WIDE_LOWEST };
        let fast = Settings { h, lowest: FAST_LOWEST, searching };
        let wide = Settings { h, lowest: wide_lowest, searching };
        while self.batch.fast.count + self.batch.wide.count > 0 {
            self.batch.run_fast(&mut self.turns, &self.rules, &fast);
            self.batch.run_wide(&mut self.turns, &self.rules, &wide);
            // Where doubles were not enough, points follow the reference beyond that step.
            for place in 0..core::mem::take(&mut self.batch.unsteady.count) {
                let point = self.batch.unsteady.items[place].point as usize;
                if self.references.plain {
                    self.batch.fates[point] = UNDECIDED;
                } else {
                    self.follow_reference(point, self.batch.unsteady_steps[place]);
                }
            }
        }
        self.batch.finish();
    }
}
