//! Tiles of the picture whose points take most of their steps together. The orbits of all
//! points of a tile are one polynomial in the place within the tile, until the terms that
//! are left out would be visible. Then the four quarters continue on their own.

use crate::cycles::{find, solve, Cycle};
use crate::orbit::{length_of, power_of_two};
use crate::path::{Offset, References, Step, Walk, TINY};
use crate::points::{note_returns, Rules, Search};
use crate::polynomial::Polynomial;

/// Pixels along the sides of the smallest tiles, and how often tiles are divided.
pub const LEAF: i32 = 8;
pub const LEVELS: usize = 4;
/// The error allowed in the smallest tiles, in pixels, as far as it can be estimated: next to
/// points where the detail shrinks fast it can be ten times larger.
const TOLERANCE: f64 = 0.0005;
/// The error left to a tile against that of its quarters. The terms that a quarter leaves
/// out are 2^-5 of those of the whole tile, so this lets it go some steps further.
const SHARE: f64 = 1.0 / 32.0;

#[derive(Clone, Copy, PartialEq)]
pub enum Kind {
    Open,
    /// All points lie inside, and the model of λ holds for them.
    Inside,
    /// The iteration limit is reached.
    Undecided,
}

/// A cycle that may attract points of a tile, and its multiplier λ + l1 u + l2 u².
#[derive(Clone, Copy)]
pub struct Hint {
    pub cycle: Cycle,
    pub l1: (f64, f64),
    pub l2: (f64, f64),
}

#[derive(Clone, Copy)]
pub struct Tile {
    pub picture: u32,
    pub column: i32,
    pub row: i32,
    pub kind: Kind,
    pub distance: Polynomial,
    pub walk: Walk,
    /// The error of the distance, as a multiple of 2^exponent.
    error: f64,
    pub search: Search,
    pub hint: Option<Hint>,
    /// Whether points of the tile may lie in the large components of periods 1 and 2.
    near_main: bool,
}

impl Tile {
    /// λ at a place in the tile, and its derivative there.
    pub fn multiplier(&self, ux: f64, uy: f64) -> Option<[f64; 4]> {
        let hint = self.hint.as_ref()?;
        let (l1, l2) = (hint.l1, hint.l2);
        let (gx, gy) = (l2.0 * ux - l2.1 * uy, l2.0 * uy + l2.1 * ux);
        let (hx, hy) = (l1.0 + gx, l1.1 + gy);
        let (x, y) = (hint.cycle.lx + hx * ux - hy * uy, hint.cycle.ly + hx * uy + hy * ux);
        Some([x, y, hx + gx, hy + gy])
    }
}

/// The part of the plane that a picture shows, in units of 2^depth from the reference.
pub struct Plane {
    pub left: f64,
    pub top: f64,
    pub step: f64,
}

/// The place of a tile: its center in pixels, and the radius of the circle around it.
pub struct Place {
    pub column: f64,
    pub row: f64,
    pub radius: f64,
}

impl Place {
    pub fn of(level: usize, column: i32, row: i32) -> Place {
        let size = f64::from(LEAF << level);
        Place {
            column: (f64::from(column) + 0.5) * size - 0.5,
            row: (f64::from(row) + 0.5) * size - 0.5,
            radius: size * core::f64::consts::FRAC_1_SQRT_2,
        }
    }

    pub fn offset(&self, plane: &Plane) -> Offset {
        Offset {
            x: plane.left + self.column * plane.step,
            y: plane.top - self.row * plane.step,
            r: self.radius * plane.step,
        }
    }
}

/// The tile of the largest size at a place.
pub fn plant(references: &References, rules: &Rules, picture: u32, column: i32, row: i32, offset: &Offset) -> Tile {
    let julia = rules.julia.is_some();
    // Unless c is fixed, the first step has led from 0 to c.
    let steps = if julia { 0 } else { 1 };
    let index = if references.plain { 0 } else { steps };
    let (exponent, unit) =
        if references.depth > TINY { (0, power_of_two(references.depth)) } else { (references.depth, 1.0) };
    Tile {
        picture,
        column,
        row,
        kind: Kind::Open,
        distance: Polynomial::linear(offset.x * unit, offset.y * unit, offset.r * unit),
        walk: Walk { exponent, critical: !julia, index, steps, record: 0 },
        error: 0.0,
        search: Search::NEW,
        hint: None,
        near_main: true,
    }
}

/// A quarter of a tile, before it goes on.
pub fn divide(whole: &Tile, column: i32, row: i32) -> Tile {
    let side = 0.125f64.sqrt();
    let vx = if column & 1 == 0 { -side } else { side };
    let vy = if row & 1 == 0 { side } else { -side };
    let mut tile = Tile { column, row, distance: whole.distance.quarter(vx, vy), ..*whole };
    tile.search.mark -= 1.0;
    if let Some([lx, ly, dx, dy]) = whole.multiplier(vx, vy) {
        let hint = tile.hint.as_mut().unwrap();
        (hint.cycle.lx, hint.cycle.ly) = (lx, ly);
        hint.l1 = (0.5 * dx, 0.5 * dy);
        hint.l2 = (0.25 * hint.l2.0, 0.25 * hint.l2.1);
    }
    tile
}

/// Looks for the multiplier across the tile from its value at the center. Returns whether the
/// center lies inside, so that following its orbit further would lead nowhere.
fn judge(references: &References, tile: &mut Tile, offset: &Offset, cycle: Cycle, smallest: bool) -> bool {
    let near = |ox: f64| solve(references, ox, offset.y, (cycle.x, cycle.y, cycle.exponent), cycle.period, 4.0);
    let (Some(right), Some(left)) = (near(offset.x + offset.r), near(offset.x - offset.r)) else {
        // The multiplier changes a lot, but its points can still be tested one by one.
        let inside = length_of(cycle.lx, cycle.ly) < 1.0;
        if inside {
            tile.hint = Some(Hint { cycle, l1: (4.0, 0.0), l2: (4.0, 0.0) });
        }
        return inside;
    };
    let hint = Hint {
        cycle,
        l1: (0.5 * (right.lx - left.lx), 0.5 * (right.ly - left.ly)),
        l2: (0.5 * (right.lx + left.lx) - cycle.lx, 0.5 * (right.ly + left.ly) - cycle.ly),
    };
    let size = length_of(cycle.lx, cycle.ly);
    let (first, second) = (length_of(hint.l1.0, hint.l1.1), length_of(hint.l2.0, hint.l2.1));
    // Next to a cusp the multiplier goes with a square root, whose slope needs more terms.
    if size + first + second < 1.0 && second < if smallest { 0.02 } else { 0.004 } && second < 0.1 * first {
        tile.kind = Kind::Inside;
    }
    if size - first - second < 1.0 {
        tile.hint = Some(hint);
    }
    size < 1.0
}

/// Whether a cycle has been found that ends the way of the tile.
#[inline(never)]
fn find_cycle(references: &References, tile: &mut Tile, offset: &Offset, smallest: bool) -> bool {
    let (x, y) = tile.distance.slope();
    let growth = length_of(x, y).log2() + f64::from(tile.walk.exponent);
    if !tile.search.is_suspicious(tile.walk.steps, growth) {
        return false;
    }
    let start = tile.walk.point(references, tile.distance.x, tile.distance.y);
    let returns = tile.search.returns;
    for &period in returns.periods() {
        if let Some(cycle) = find(references, offset.x, offset.y, start, period, 1.5) {
            if judge(references, tile, offset, cycle, smallest) {
                return true;
            }
        }
    }
    false
}

/// Takes the steps that all points of the tile can take together.
pub fn grow<const PLAIN: bool>(references: &References, rules: &Rules, tile: &mut Tile, offset: &Offset, level: usize) {
    if tile.kind != Kind::Open {
        return;
    }
    // What every step adds: the c of the tile, or that of a Julia set, from the reference.
    let added = match rules.julia {
        Some((x, y)) => if PLAIN { Offset { x, y, r: 0.0 } } else { Offset { x: 0.0, y: 0.0, r: 0.0 } },
        None => *offset,
    };
    let julia = rules.julia.is_some();
    let smallest = level == 0;
    let radius = f64::from(LEAF << level) * core::f64::consts::FRAC_1_SQRT_2;
    let mut tolerance = TOLERANCE;
    for _ in 0..level {
        tolerance *= SHARE;
    }
    if !julia {
        if let Some(hint) = tile.hint.take() {
            let start = (hint.cycle.x, hint.cycle.y, hint.cycle.exponent);
            // Next to a root, the cycle of the whole tile may be a shorter one here, repeated.
            if let Some(cycle) = find(references, offset.x, offset.y, start, hint.cycle.period, 4.0) {
                if judge(references, tile, offset, cycle, smallest) {
                    return;
                }
            }
        }
        if tile.hint.is_none() && tile.near_main {
            tile.near_main = false;
            for period in [1, 2] {
                if let Some(cycle) = find(references, offset.x, offset.y, (0.0, 0.0, 0), period, 4.0) {
                    let inside = judge(references, tile, offset, cycle, smallest);
                    tile.near_main |= tile.hint.is_some();
                    if inside {
                        return;
                    }
                }
            }
        }
    }

    let Tile { mut distance, mut walk, mut error, .. } = *tile;
    let mut target = tile.search.target(walk.steps);
    loop {
        let (rx, ry) = if PLAIN { (0.0, 0.0) } else { references.of(walk.critical).at(walk.index) };
        let scale = if PLAIN { 1.0 } else { walk.scale() };
        let (zx, zy) = (rx + scale * distance.x, ry + scale * distance.y);
        let size = zx * zx + zy * zy;
        if size > rules.bounded {
            break;
        }
        if walk.steps >= rules.limit {
            tile.kind = Kind::Undecided;
            break;
        }
        let sizes = distance.sizes();
        if julia {
            if let Some(trap) = rules.trap {
                let reach = length_of(zx - trap.x, zy - trap.y) + sizes.sum * scale;
                if reach * reach < trap.radius {
                    tile.kind = Kind::Inside;
                    break;
                }
            }
        } else {
            if tile.search.returns.add(walk.steps, zx.abs() + zy.abs()) {
                target = tile.search.target(walk.steps);
            }
            if walk.steps >= target {
                (tile.distance, tile.walk) = (distance, walk);
                if find_cycle(references, tile, offset, smallest) {
                    break;
                }
                target = tile.search.target(walk.steps);
            }
        }
        if !PLAIN && walk.is_lost(references, size, distance.x * distance.x + distance.y * distance.y) {
            (distance.x, distance.y) = (zx, zy);
            walk.restart();
            if let Some(factor) = walk.rescaling(distance.largest()) {
                distance = distance.scaled(factor);
                error *= factor;
            }
            // The step from 0 magnifies nothing yet, so the sizes are taken once more.
            continue;
        }

        let mut next_walk = walk;
        let (next, magnified, c, length) = if PLAIN {
            let step = Step { ax: 0.0, ay: 0.0, bx: 1.0, by: 0.0, cx: 1.0, cy: 0.0, length: 1 };
            let (next, magnified) = distance.after::<true>(&step, &added);
            (next, magnified, 1.0, 1)
        } else if walk.is_near_zero(rx, ry) {
            let (x, y, step) = next_walk.near_zero(references, distance.x, distance.y, !julia);
            let (next, magnified) = distance.moved_to(x, y).after::<false>(&step, &added);
            (next, magnified, step.cx, 1)
        } else {
            let reach = length_of(distance.x, distance.y) + sizes.sum;
            let step = walk.next(references, rx, ry, reach, target.min(rules.limit) - walk.steps);
            if step.length == 1 && walk.exponent == 0 {
                let (next, magnified) = distance.after::<true>(&step, &added);
                (next, magnified, 1.0, 1)
            } else {
                let (next, magnified) = distance.after::<false>(&step, &added);
                (next, magnified, step.cx.abs() + step.cy.abs(), step.length)
            }
        };
        // How far the polynomial is off then: the terms it leaves out, and the error so far.
        let next_error = (magnified + 2.0 * c * sizes.sum) * error + c * sizes.lost;
        if !(next_error * radius <= tolerance * next.steepness()) {
            break;
        }
        (distance, error) = (next, next_error);
        if PLAIN {
            walk.steps += 1;
            continue;
        }
        next_walk.advance(length);
        walk = next_walk;
        if length > 1 {
            note_returns(references, &mut walk, &mut tile.search.returns);
        }
        if let Some(factor) = walk.rescaling(distance.largest()) {
            distance = distance.scaled(factor);
            error *= factor;
        }
    }
    (tile.distance, tile.walk, tile.error) = (distance, walk, error);
}
