//! Follows points of the Mandelbrot set and of Julia sets of z² + c, as described in
//! src/rendering/raster/quadratic-kernel.js, which writes the settings and the points.

mod batch;
mod cycles;
mod kernel;
mod lanes;
mod orbit;
mod path;
mod points;
mod polynomial;
mod race;
mod settings;
mod shortcuts;
mod tiles;
mod turns;
mod vector;

use core::cell::UnsafeCell;
use core::ptr::addr_of_mut;

use batch::BATCH;
use kernel::Kernel;

struct Shared(UnsafeCell<Kernel>);
unsafe impl Sync for Shared {}

// All zeros, so that the tables take no room in the file. No picture has the number 0.
static KERNEL: Shared = Shared(UnsafeCell::new(unsafe { core::mem::zeroed() }));

fn kernel() -> &'static mut Kernel {
    unsafe { &mut *KERNEL.0.get() }
}

/// The most points that follow() takes at once.
#[no_mangle]
pub extern "C" fn capacity() -> u32 {
    BATCH as u32
}

#[no_mangle]
pub extern "C" fn settings() -> *mut f64 {
    unsafe { addr_of_mut!((*KERNEL.0.get()).settings).cast() }
}

#[no_mangle]
pub extern "C" fn columns() -> *mut f64 {
    unsafe { addr_of_mut!((*KERNEL.0.get()).batch.columns).cast() }
}

#[no_mangle]
pub extern "C" fn rows() -> *mut f64 {
    unsafe { addr_of_mut!((*KERNEL.0.get()).batch.rows).cast() }
}

#[no_mangle]
pub extern "C" fn values() -> *mut f64 {
    unsafe { addr_of_mut!((*KERNEL.0.get()).batch.values).cast() }
}

#[no_mangle]
pub extern "C" fn fates() -> *mut u8 {
    unsafe { addr_of_mut!((*KERNEL.0.get()).batch.fates).cast() }
}

extern "C" {
    static __heap_base: u8;
}

/// The first address that the kernel does not use itself.
#[no_mangle]
pub extern "C" fn free_memory() -> *const u8 {
    unsafe { &__heap_base }
}

/// Starts a picture with the present settings.
#[no_mangle]
pub extern "C" fn begin() {
    kernel().begin();
}

/// Follows the first `count` points of the batch and writes their fates and values.
#[no_mangle]
pub extern "C" fn follow(count: u32) {
    kernel().follow((count as usize).min(BATCH));
}
