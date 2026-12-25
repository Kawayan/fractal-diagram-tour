//! Points that go alone, with their distance to the reference orbit.

use crate::cycles::{find, Cycle, Returns};
use crate::orbit::length_of;
use crate::path::{Offset, Path, References, Walk};

/// How an orbit ends.
pub const UNDECIDED: u8 = 0;
pub const ESCAPED: u8 = 1;
pub const INSIDE: u8 = 2;
pub const DENSE: u8 = 3;

pub struct Rules {
    /// The c of a Julia set.
    pub julia: Option<(f64, f64)>,
    pub limit: u32,
    /// Orbits within this squared radius count as bounded, and all others escape.
    pub bounded: f64,
    /// The squared derivative of a bounded orbit from which on its point is too close to the
    /// boundary to have a color.
    pub roughest: f64,
    /// The attracting cycle of a Julia set.
    pub trap: Option<Trap>,
}

/// A point of the cycle, and the squared radius of a circle around it that holds orbits.
#[derive(Clone, Copy)]
pub struct Trap {
    pub x: f64,
    pub y: f64,
    pub radius: f64,
    pub period: u32,
}

impl Trap {
    #[inline(always)]
    pub fn holds(&self, x: f64, y: f64) -> bool {
        (x - self.x) * (x - self.x) + (y - self.y) * (y - self.y) < self.radius
    }
}

impl Rules {
    /// Whether an orbit falls into the trap soon.
    pub fn traps(&self, mut x: f64, mut y: f64) -> bool {
        let (Some(trap), Some((cx, cy))) = (self.trap, self.julia) else {
            return false;
        };
        for _ in 0..64 + 8 * trap.period {
            if trap.holds(x, y) {
                return true;
            }
            let next = x * x - y * y + cx;
            y = 2.0 * x * y + cy;
            x = next;
        }
        false
    }
}

pub enum End {
    Escaped,
    Inside(Option<Cycle>),
    Dense,
    Undecided,
    /// The derivative is so large that the orbit can go on in plain doubles.
    Steady,
}

/// What is known about a cycle that may attract an orbit.
#[derive(Clone, Copy)]
pub struct Search {
    pub returns: Returns,
    /// The number of steps at which the next test is due.
    pub test: u32,
    /// The derivative at the last test. It stays bounded where a cycle attracts the orbit.
    pub mark: f64,
}

impl Search {
    pub const NEW: Search = Search { returns: Returns::NONE, test: 32, mark: f64::NEG_INFINITY };

    /// Notes a test at which the derivative was 2^growth. Returns whether a cycle may attract
    /// the orbit: after n steps towards one the derivative is proportional to 1 - λⁿ, so
    /// twice as many steps at most double it.
    pub fn is_suspicious(&mut self, steps: u32, growth: f64) -> bool {
        let suspicious = growth < self.mark + 1.05;
        self.mark = growth;
        self.test = steps.saturating_mul(2);
        suspicious
    }

    /// The step of the next test, after `steps` steps. The orbit is near the point of the
    /// cycle that is closest to 0 then.
    pub fn target(&self, steps: u32) -> u32 {
        self.returns.round_up(self.test.max(steps + 1))
    }
}

/// Follows a point until its orbit ends, or until its squared derivative exceeds `steady`
/// after at least `least` steps.
pub fn follow(
    references: &References,
    rules: &Rules,
    path: &mut Path,
    offset: &Offset,
    search: &mut Search,
    steady: f64,
    least: u32,
) -> End {
    let julia = rules.julia.is_some();
    let mut target = search.target(path.walk.steps);
    loop {
        let (zx, zy) = path.point(references);
        let size = zx * zx + zy * zy;
        if size > rules.bounded {
            return End::Escaped;
        }
        let steps = path.walk.steps;
        if steps >= rules.limit {
            return End::Undecided;
        }
        if julia {
            if rules.trap.is_some_and(|trap| trap.holds(zx, zy)) {
                return End::Inside(None);
            }
        } else {
            if search.returns.add(steps, zx.abs() + zy.abs()) {
                target = search.target(steps);
            }
            if steps >= target {
                if let Some(cycle) = find_cycle(references, path, offset, search) {
                    return End::Inside(Some(cycle));
                }
                target = search.target(steps);
            }
        }
        if path.walk.exponent == 0 {
            let steep = path.vx * path.vx + path.vy * path.vy;
            if steep > rules.roughest {
                return End::Dense;
            }
            if steep > steady && steps > least {
                return End::Steady;
            }
            path.rebase(references, zx, zy);
        }
        if path.advance(references, offset, !julia, target.min(rules.limit)) > 1 {
            note_returns(references, &mut path.walk, &mut search.returns);
        }
    }
}

#[inline(never)]
fn find_cycle(references: &References, path: &Path, offset: &Offset, search: &mut Search) -> Option<Cycle> {
    let growth = length_of(path.vx, path.vy).log2() + f64::from(path.walk.exponent);
    if !search.is_suspicious(path.walk.steps, growth) {
        return None;
    }
    let start = path.walk.point(references, path.x, path.y);
    for &period in search.returns.periods() {
        if let Some(cycle) = find(references, offset.x, offset.y, start, period, 1.0) {
            if cycle.is_attracting() {
                return Some(cycle);
            }
        }
    }
    None
}

/// The closest returns of the reference in the stretch that a skip has jumped over are those
/// of the point, too.
#[inline(always)]
pub fn note_returns(references: &References, walk: &mut Walk, returns: &mut Returns) {
    let orbit = references.of(walk.critical);
    while walk.record < orbit.record_count {
        let index = unsafe { *orbit.records.add(walk.record as usize) } as u32;
        if index >= walk.index {
            return;
        }
        let (x, y) = orbit.at(index);
        returns.add(index, x.abs() + y.abs());
        walk.record += 1;
    }
}
