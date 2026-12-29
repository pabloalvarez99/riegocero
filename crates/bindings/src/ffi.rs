//! The wasm exports. The page owns every buffer: it asks for memory, writes, calls, reads
//! and gives the memory back.
#![allow(unsafe_code)]

use crate::cold::cold;
use crate::{Refused, WATER_IN, WATER_OUT, water};

/// Room for `len` doubles, zeroed. Release with [`rc_free`] and the same `len`.
#[unsafe(no_mangle)]
pub extern "C" fn rc_alloc(len: usize) -> *mut f64 {
    Box::into_raw(vec![0.0f64; len].into_boxed_slice()).cast()
}

/// # Safety
/// `ptr` must come from [`rc_alloc`] with this `len` and not have been freed.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rc_free(ptr: *mut f64, len: usize) {
    // SAFETY: the caller hands back exactly the slice rc_alloc leaked.
    drop(unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)) });
}

/// Returns 0 and fills `out`, or 1 when the input cannot be used.
///
/// # Safety
/// `input` must hold [`WATER_IN`] doubles, `out` room for [`WATER_OUT`], and `crop`
/// `crop_len` readable bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rc_water(
    input: *const f64,
    crop: *const u8,
    crop_len: usize,
    out: *mut f64,
) -> u32 {
    // SAFETY: sizes and validity are the caller's contract, stated above.
    let (input, crop) = unsafe {
        (
            &*input.cast::<[f64; WATER_IN]>(),
            std::slice::from_raw_parts(crop, crop_len),
        )
    };
    match std::str::from_utf8(crop)
        .map_err(|_| Refused)
        .and_then(|c| water(input, c))
    {
        Ok(result) => {
            // SAFETY: `out` has room for WATER_OUT doubles.
            unsafe { out.cast::<[f64; WATER_OUT]>().write(result) };
            0
        }
        Err(Refused) => 1,
    }
}

/// Returns 0 and fills `out`, or 1 when the input cannot be used or `out` is not the size of
/// the result.
///
/// # Safety
/// `input` must hold `len` doubles and `out` have room for `out_len`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn rc_cold(
    input: *const f64,
    len: usize,
    out: *mut f64,
    out_len: usize,
) -> u32 {
    // SAFETY: sizes and validity are the caller's contract, stated above.
    let (input, out) = unsafe {
        (
            std::slice::from_raw_parts(input, len),
            std::slice::from_raw_parts_mut(out, out_len),
        )
    };
    match cold(input) {
        Ok(result) if result.len() == out.len() => {
            out.copy_from_slice(&result);
            0
        }
        _ => 1,
    }
}

// Run natively by the gate, and under Miri every night by `scripts/miri.sh`.
#[cfg(test)]
mod tests {
    use super::{rc_alloc, rc_cold, rc_free, rc_water};
    use crate::cold::{HEADER, shape};
    use crate::{WATER_IN, WATER_OUT};

    /// What the page does: reserve, write, call, copy the answer out, free both.
    fn ask_cold(input: &[f64], out_len: usize) -> (u32, Vec<f64>) {
        let (from, out) = (rc_alloc(input.len()), rc_alloc(out_len));
        // SAFETY: both are fresh buffers of the sizes given, freed once below.
        unsafe {
            std::ptr::copy_nonoverlapping(input.as_ptr(), from, input.len());
            let code = rc_cold(from, input.len(), out, out_len);
            let answer = std::slice::from_raw_parts(out, out_len).to_vec();
            rc_free(from, input.len());
            rc_free(out, out_len);
            (code, answer)
        }
    }

    #[test]
    fn a_night_crosses_the_border_and_a_wrong_size_is_refused() {
        let (nx, ny, hours) = (8usize, 8usize, 2usize);
        let mut input = vec![nx as f64, ny as f64, 60.0, 300.0, hours as f64];
        assert_eq!(input.len(), HEADER);
        input.extend([9.0, -1.0, 0.5, 0.0, 8.0, -1.0, 0.5, 0.0]);
        input.extend((0..nx * ny).map(|i| 200.0 + (i % nx) as f64));
        let (x, y, frames) = shape(nx, ny, hours);
        assert_eq!(ask_cold(&input, x * y * frames).0, 0);
        assert_eq!(ask_cold(&input, 1).0, 1);
        assert_eq!(ask_cold(&input[..input.len() - 1], x * y * frames).0, 1);
        assert_eq!(ask_cold(&[], 1).0, 1);
    }

    #[test]
    fn a_dose_crosses_the_border_and_an_unknown_crop_is_refused() {
        const N: f64 = f64::NAN;
        let input: [f64; WATER_IN] = [
            -30.6, 250.0, 10.0, 12.0, 29.0, 11.0, N, N, 2.0, 2.0, N, 2.0, 0.0, 4.0, 1.0, 3.0, N, N,
            2.0, 0.0, N, N, N, N,
        ];
        for (crop, expected) in [("table_grape", 0), ("no_such_crop", 1), ("", 1)] {
            let (from, out) = (rc_alloc(WATER_IN), rc_alloc(WATER_OUT));
            let name = crop.as_bytes();
            // SAFETY: the buffers have the sizes `rc_water` asks for and are freed once.
            unsafe {
                std::ptr::copy_nonoverlapping(input.as_ptr(), from, WATER_IN);
                assert_eq!(rc_water(from, name.as_ptr(), name.len(), out), expected);
                rc_free(from, WATER_IN);
                rc_free(out, WATER_OUT);
            }
        }
    }
}
