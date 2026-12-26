//! Turns: orbits pass close to 0 again and again in and around the small copies of the set.
//! From a point z close to 0, the orbit after p steps is a polynomial in w = z² and in the
//! offset e of c, and a short one as long as both are small. All points of a tile share it,
//! so a turn through a copy of any period costs as much as a few steps.

use crate::shortcuts::{Complex, Shortcuts, MOST, POWERS, ZERO};

/// Powers of e. The higher ones are too small to matter for the higher powers of w.
const ORDERS: usize = 4;
const fn powers(order: usize) -> usize {
    POWERS - 2 * order
}
const SHORTEST: u32 = 8;
/// Longer turns are not worth the time that it takes to find them.
const LONGEST: u32 = 2048;
const LONGEST_SMALL: u32 = 128;
/// The errors allowed by the offset of c: in pixels, and of the factor of w. The latter is a
/// part of the multiplier of a cycle, whose change from pixel to pixel shades the domes.
const OFFSET_ERROR: f64 = 1e-3;
const FACTOR_ERROR: f64 = 1e-4;

/// The factors of eʲ wᵏ.
type Terms = [[Complex; POWERS]; ORDERS];

/// z² + c + e for a polynomial z.
fn step(terms: &Terms, cx: f64, cy: f64) -> Terms {
    let mut next = [[ZERO; POWERS]; ORDERS];
    for order in 0..ORDERS {
        for first in 0..=order / 2 {
            let (a, b) = (&terms[first], &terms[order - first]);
            // Products of different orders appear twice.
            let times = if 2 * first == order { 1.0 } else { 2.0 };
            for j in 0..powers(order) {
                let factor = a[j].scaled(times);
                for k in 0..powers(order) - j {
                    next[order][j + k] = next[order][j + k].plus(factor.times(b[k]));
                }
            }
        }
    }
    next[0][0] = next[0][0].plus(Complex { x: cx, y: cy });
    next[1][0].x += 1.0;
    next
}

#[derive(Clone, Copy)]
struct Turn {
    period: u32,
    terms: Terms,
}

/// The turns of a tile around the point c = (cx, cy).
#[derive(Clone, Copy)]
struct Turns {
    picture: u32,
    column: i32,
    row: i32,
    cx: f64,
    cy: f64,
    /// The number of steps up to which turns have been looked for.
    longest: u32,
    items: [Turn; MOST],
    count: usize,
}

impl Turns {
    /// Looks for turns of up to `longest` steps. They have to hold for all offsets up to
    /// `radius`, and `h` is the distance of two pixels.
    fn find(cx: f64, cy: f64, radius: f64, h: f64, longest: u32) -> Turns {
        let none = Turn { period: 0, terms: [[ZERO; POWERS]; ORDERS] };
        let mut turns = Turns { picture: 0, column: 0, row: 0, cx, cy, longest, items: [none; MOST], count: 0 };
        // The periods are the steps at which the orbit of 0 comes closer to 0 than before.
        let mut periods = [0; MOST];
        let (mut x, mut y, mut nearest) = (cx, cy, f64::INFINITY);
        for steps in 1..=longest {
            let size = x * x + y * y;
            if size > 16.0 {
                break;
            }
            if size < nearest {
                nearest = size;
                if steps >= SHORTEST {
                    periods.copy_within(1.., 0);
                    periods[MOST - 1] = steps;
                }
            }
            (x, y) = (x * x - y * y + cx, 2.0 * x * y + cy);
        }
        let mut terms = [[ZERO; POWERS]; ORDERS];
        terms[0][0] = Complex { x: cx, y: cy };
        terms[0][1].x = 1.0;
        terms[1][0].x = 1.0;
        let mut steps = 1;
        for period in periods {
            if period == 0 {
                continue;
            }
            while steps < period {
                terms = step(&terms, cx, cy);
                steps += 1;
            }
            // Each order adds about the same part of the one before.
            let left_out = |power: usize| {
                let [.., second, third] = terms.map(|powers| powers[power].size());
                third * third / second * radius.powi(4)
            };
            if left_out(0) > OFFSET_ERROR * h * terms[1][0].size() || left_out(1) > FACTOR_ERROR * terms[0][1].size() {
                break;
            }
            turns.items[turns.count] = Turn { period, terms };
            turns.count += 1;
        }
        turns
    }

    /// The turns for one c.
    fn at(&self, cx: f64, cy: f64) -> Shortcuts {
        let e = Complex { x: cx - self.cx, y: cy - self.cy };
        let mut shortcuts = Shortcuts::none(cx, cy, self.longest);
        for turn in &self.items[..self.count] {
            let (mut values, mut by_c) = ([ZERO; POWERS], [ZERO; POWERS]);
            for power in 0..POWERS {
                for order in (0..ORDERS).rev() {
                    by_c[power] = by_c[power].times(e).plus(values[power]);
                    values[power] = values[power].times(e).plus(turn.terms[order][power]);
                }
            }
            shortcuts.add(turn.period, &values, &by_c);
        }
        shortcuts
    }
}

/// Tiles of 64 and of 8 pixels share their turns. Two rows of them are kept.
const WIDE: usize = 256;
const SMALL: usize = 512;

/// Whether turns of up to `longest` steps are too few for an orbit of `steps` steps.
pub fn is_outdated(longest: u32, steps: u32) -> bool {
    longest < LONGEST && 4 * longest <= steps
}

/// The turns of the tiles in work.
pub struct TurnCache {
    pub picture: u32,
    wide: [Turns; 2 * WIDE],
    small: [Turns; 2 * SMALL],
}

impl TurnCache {
    /// The shortcuts for the point c at a place of the picture, whose orbit has taken a number
    /// of steps already. `h` is the distance of two pixels, or 0 where all share one c.
    pub fn at(&mut self, column: f64, row: f64, cx: f64, cy: f64, h: f64, steps: u32) -> Shortcuts {
        let mut look = |size: f64, longest: u32| {
            let (tile_column, tile_row) =
                if h == 0.0 { (0, 0) } else { (((column + 0.5) / size).floor() as i32, ((row + 0.5) / size).floor() as i32) };
            let (tiles, kept) = if size == 64.0 { (&mut self.wide[..], WIDE) } else { (&mut self.small[..], SMALL) };
            let turns = &mut tiles[(tile_row & 1) as usize * kept + (tile_column as usize & (kept - 1))];
            let known = turns.picture == self.picture && turns.column == tile_column && turns.row == tile_row;
            if !known || turns.longest < longest && is_outdated(turns.longest, steps) {
                let middle = |tile: i32| (f64::from(tile) + 0.5) * size - 0.5;
                let (x, y) = if h == 0.0 {
                    (cx, cy)
                } else {
                    (cx + (middle(tile_column) - column) * h, cy + (row - middle(tile_row)) * h)
                };
                let radius = size * core::f64::consts::FRAC_1_SQRT_2 * h;
                *turns = Turns::find(x, y, radius, h, longest.min(steps));
                (turns.picture, turns.column, turns.row) = (self.picture, tile_column, tile_row);
            }
            turns.at(cx, cy)
        };
        let wide = look(64.0, LONGEST);
        if !wide.is_empty() {
            return wide;
        }
        let mut small = look(8.0, LONGEST_SMALL);
        small.longest = wide.longest;
        small
    }
}
