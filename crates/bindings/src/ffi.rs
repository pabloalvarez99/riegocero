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
