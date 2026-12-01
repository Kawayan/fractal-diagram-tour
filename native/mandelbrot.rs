#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
use core::arch::wasm32::*;

const INTERIOR: f64 = -1.0;

fn known_interior(cx: f64, cy: f64) -> bool {
    let cy_squared = cy * cy;
    let offset = cx - 0.25;
    let q = offset * offset + cy_squared;
    let bulb = cx + 1.0;
    q * (q + offset) <= cy_squared * 0.25 || bulb * bulb + cy_squared <= 0.0625
}

#[inline]
fn escape_tone(iteration: u32, magnitude: f64) -> f64 {
    let smooth = f64::from(iteration) + 1.0 - (magnitude.log2() / 2.0).log2();
    smooth.max(0.0).ln_1p()
}

#[inline]
fn escape(cx: f64, cy: f64, iterations: u32) -> f64 {
    if known_interior(cx, cy) {
        return INTERIOR;
    }
    let (mut x, mut y) = (0.0, 0.0);
    for iteration in 0..iterations {
        let xx = x * x;
        let yy = y * y;
        let magnitude = xx + yy;
        if magnitude > 16.0 {
            return escape_tone(iteration, magnitude);
        }
        y = 2.0 * x * y + cy;
        x = xx - yy + cx;
    }
    INTERIOR
}

#[cfg(all(target_arch = "wasm32", target_feature = "simd128"))]
fn escape_pair(first: (f64, f64), second: (f64, f64), iterations: u32) -> [f64; 2] {
    if known_interior(first.0, first.1) || known_interior(second.0, second.1) {
        return [escape(first.0, first.1, iterations), escape(second.0, second.1, iterations)];
    }
    let cx = f64x2(first.0, second.0);
    let cy = f64x2(first.1, second.1);
    let two = f64x2_splat(2.0);
    let limit = f64x2_splat(16.0);
    let mut x = f64x2_splat(0.0);
    let mut y = x;
    let mut result = [INTERIOR; 2];
    let mut finished = 0;
    for iteration in 0..iterations {
        let xx = f64x2_mul(x, x);
        let yy = f64x2_mul(y, y);
        let magnitude = f64x2_add(xx, yy);
        let escaped = i64x2_bitmask(f64x2_gt(magnitude, limit)) & !finished;
        if escaped != 0 {
            if escaped & 1 != 0 {
                result[0] = escape_tone(iteration, f64x2_extract_lane::<0>(magnitude));
            }
            if escaped & 2 != 0 {
                result[1] = escape_tone(iteration, f64x2_extract_lane::<1>(magnitude));
            }
            finished |= escaped;
            if finished == 3 {
                break;
            }
        }
        y = f64x2_add(f64x2_mul(f64x2_mul(two, x), y), cy);
        x = f64x2_add(f64x2_sub(xx, yy), cx);
    }
    result
}

#[cfg(not(all(target_arch = "wasm32", target_feature = "simd128")))]
fn escape_pair(first: (f64, f64), second: (f64, f64), iterations: u32) -> [f64; 2] {
    [escape(first.0, first.1, iterations), escape(second.0, second.1, iterations)]
}

pub struct MandelbrotFrame {
    width: usize,
    height: usize,
    iterations: u32,
    left: f64,
    top: f64,
    step: f64,
    frequency: f64,
    offset: f64,
    colors: Vec<u32>,
    pixels: Vec<u32>,
    tones: Vec<f32>,
}

impl MandelbrotFrame {
    #[inline]
    fn color(&self, tone: f64) -> u32 {
        let bands = self.colors.len() - 1;
        if tone == INTERIOR {
            return self.colors[bands];
        }
        let phase = tone * self.frequency + self.offset;
        let index = ((phase - phase.floor()) * bands as f64) as usize;
        self.colors[index.min(bands - 1)]
    }

    #[inline]
    fn paint(&mut self, index: usize, tone: f64) {
        self.pixels[index] = self.color(tone);
        if !self.tones.is_empty() {
            self.tones[index] = tone as f32;
        }
    }

    fn render_rows(&mut self, first: usize, last: usize) {
        for row in first..last {
            let cy = self.top - row as f64 * self.step;
            let start = row * self.width;
            let mut column = 0;
            while column + 1 < self.width {
                let left = self.left + column as f64 * self.step;
                let right = self.left + (column + 1) as f64 * self.step;
                let [first, second] = escape_pair((left, cy), (right, cy), self.iterations);
                self.paint(start + column, first);
                self.paint(start + column + 1, second);
                column += 2;
            }
            if column < self.width {
                let cx = self.left + column as f64 * self.step;
                self.paint(start + column, escape(cx, cy, self.iterations));
            }
        }
    }

    fn refine_rows(&mut self, first: usize, last: usize) {
        let differs = |left: f32, right: f32| f64::from((left - right).abs()) > 0.14;
        for row in first..last {
            for column in 0..self.width {
                let index = row * self.width + column;
                let tone = self.tones[index];
                let across_x = (column > 0 && differs(tone, self.tones[index - 1]))
                    || (column + 1 < self.width && differs(tone, self.tones[index + 1]));
                let across_y = (row > 0 && differs(tone, self.tones[index - self.width]))
                    || (row + 1 < self.height && differs(tone, self.tones[index + self.width]));
                if !(across_x || across_y) {
                    continue;
                }
                let dx = if across_x { 0.25 } else { 0.0 };
                let diagonal = if (column + row) % 2 == 0 { 0.25 } else { -0.25 };
                let dy = if across_y { diagonal } else { 0.0 };
                let first = (
                    self.left + (column as f64 - dx) * self.step,
                    self.top - (row as f64 - dy) * self.step,
                );
                let second = (
                    self.left + (column as f64 + dx) * self.step,
                    self.top - (row as f64 + dy) * self.step,
                );
                let [first, second] = escape_pair(first, second, self.iterations);
                let a = self.color(first).to_le_bytes();
                let b = self.color(second).to_le_bytes();
                let mut middle = self.pixels[index].to_le_bytes();
                for channel in 0..3 {
                    let weighted = 2 * u16::from(middle[channel]) + u16::from(a[channel]) + u16::from(b[channel]);
                    middle[channel] = ((weighted + 2) / 4) as u8;
                }
                self.pixels[index] = u32::from_le_bytes(middle);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn mandelbrot_frame(
    width: usize, height: usize, iterations: u32, refine: u32,
    left: f64, top: f64, step: f64, frequency: f64, offset: f64, bands: usize,
) -> *mut MandelbrotFrame {
    Box::into_raw(Box::new(MandelbrotFrame {
        width, height, iterations, left, top, step, frequency, offset,
        colors: vec![0; bands],
        pixels: vec![0; width * height],
        tones: if refine == 0 { Vec::new() } else { vec![0.0; width * height] },
    }))
}

// The worker owns each frame handle and releases it after copying the pixels.
#[no_mangle]
pub unsafe extern "C" fn mandelbrot_colors(frame: *mut MandelbrotFrame) -> *mut u32 {
    unsafe { (*frame).colors.as_mut_ptr() }
}

#[no_mangle]
pub unsafe extern "C" fn mandelbrot_pixels(frame: *const MandelbrotFrame) -> *const u32 {
    unsafe { (*frame).pixels.as_ptr() }
}

#[no_mangle]
pub unsafe extern "C" fn mandelbrot_rows(frame: *mut MandelbrotFrame, first: usize, last: usize, refine: u32) {
    let frame = unsafe { &mut *frame };
    if refine == 0 {
        frame.render_rows(first, last);
    } else {
        frame.refine_rows(first, last);
    }
}

#[no_mangle]
pub unsafe extern "C" fn mandelbrot_free(frame: *mut MandelbrotFrame) {
    drop(unsafe { Box::from_raw(frame) });
}
