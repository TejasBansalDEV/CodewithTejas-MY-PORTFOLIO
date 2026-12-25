//! Two jobs the browser hands to WebAssembly:
//! ranking search results, and printing cover art for projects without a picture.
//!
//! There are no dependencies and no generated glue; `lib/wasm/index.ts` calls
//! these functions directly.

mod print;
mod search;

use std::alloc::{alloc, dealloc, Layout};

/// Room for JavaScript to write into.
#[no_mangle]
pub extern "C" fn take(len: usize) -> *mut u8 {
    unsafe { alloc(Layout::from_size_align(len.max(1), 8).unwrap()) }
}

/// # Safety
/// `ptr` must come from `take` with the same length.
#[no_mangle]
pub unsafe extern "C" fn give(ptr: *mut u8, len: usize) {
    dealloc(ptr, Layout::from_size_align(len.max(1), 8).unwrap());
}

/// Scores one entry against a query. Zero means it does not match.
///
/// # Safety
/// Both ranges must be valid for reads.
#[no_mangle]
pub unsafe extern "C" fn score(q: *const u8, ql: usize, t: *const u8, tl: usize) -> f32 {
    let query = String::from_utf8_lossy(std::slice::from_raw_parts(q, ql));
    let text = String::from_utf8_lossy(std::slice::from_raw_parts(t, tl));
    search::score(&query, &text)
}

/// Prints cover art as RGBA pixels into `out`.
///
/// # Safety
/// `out` must hold `w * h * 4` bytes.
#[no_mangle]
pub unsafe extern "C" fn cover(seed: u32, w: usize, h: usize, out: *mut u8) {
    print::cover(seed, w, h, std::slice::from_raw_parts_mut(out, w * h * 4));
}
