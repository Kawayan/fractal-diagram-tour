//! Reads the numbers that createKernelFollower() in src/rendering/raster/quadratic-kernel.js
//! writes before each picture. The order there and here has to be the same.

use crate::orbit::{Orbit, Skip, Small};
use crate::path::References;
use crate::points::{Rules, Trap};
use crate::tiles::Plane;

pub const COUNT: usize = 48;

pub fn read(s: &[f64; COUNT], rules: &mut Rules, plane: &mut Plane, base: &mut (f64, f64), references: &mut References) {
    *rules = Rules {
        julia: if s[0] != 0.0 { Some((s[6], s[7])) } else { None },
        limit: s[8] as u32,
        bounded: s[9],
        roughest: s[10],
        trap: if s[11] != 0.0 {
            Some(Trap { x: s[12], y: s[13], radius: s[14], period: s[36] as u32 })
        } else {
            None
        },
    };
    *plane = Plane { step: s[3], left: s[4], top: s[5] };
    *base = (s[6], s[7]);
    let read = |from: usize, old: &Orbit| {
        let pointer = |at: usize| s[from + at] as usize;
        let mut orbit = Orbit {
            re: pointer(0) as *const f64,
            im: pointer(1) as *const f64,
            length: s[from + 2] as u32,
            end: if s[from + 3] != 0.0 { s[from + 2] as u32 - 1 } else { u32::MAX },
            records: pointer(4) as *const f64,
            record_count: s[from + 5] as u32,
            small: pointer(6) as *const Small,
            small_count: s[from + 7] as u32,
            table: pointer(8) as *mut Skip,
            ..*old
        };
        if s[from + 9] != 0.0 {
            orbit.prepare_skips(s[15]);
        }
        orbit
    };
    references.plain = s[1] == 0.0;
    references.depth = s[2] as i32;
    if !references.plain {
        let critical = read(26, &references.critical);
        references.main = if s[0] != 0.0 { read(16, &references.main) } else { critical };
        references.critical = critical;
    }
}
