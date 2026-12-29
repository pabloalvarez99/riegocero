use riegocero_bindings::cold::{cold, shape};

/// The night that `web/tests/wasm.test.ts` also runs: a V valley falling to the south.
fn input() -> Vec<f64> {
    let (nx, ny, hours) = (40usize, 40usize, 4usize);
    let mut v = vec![nx as f64, ny as f64, 60.0, 300.0, hours as f64];
    for h in 0..hours {
        v.extend([9.0 - h as f64, -1.0, 0.5, 0.0]);
    }
    for y in 0..ny {
        for x in 0..nx {
            v.push(200.0 + 8.0 * (x as f64 - 20.0).abs() - 0.5 * y as f64);
        }
    }
    v
}

/// FNV-1a over the bits of every value.
fn digest(values: &[f64]) -> u64 {
    values
        .iter()
        .flat_map(|v| v.to_bits().to_le_bytes())
        .fold(0xcbf2_9ce4_8422_2325, |h, b| {
            (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)
        })
}

#[test]
fn cold_air_gathers_on_the_floor_and_matches_the_recorded_night() {
    let out = cold(&input()).unwrap();
    let (nx, ny, frames) = shape(40, 40, 4);
    assert_eq!(out.len(), nx * ny * frames);
    let last = &out[(frames - 1) * nx * ny..];
    let row = 10 * nx;
    assert!(
        last[row + 10] > 3.0 * last[row + 1],
        "{} {}",
        last[row + 10],
        last[row + 1]
    );
    let recorded = include_str!("cold.golden").trim();
    assert_eq!(format!("{:016x}", digest(&out)), recorded);
}

#[test]
fn a_missing_value_or_wrong_size_is_refused() {
    let mut bad = input();
    bad[6] = f64::NAN;
    assert!(cold(&bad).is_err());
    let mut short = input();
    short.pop();
    assert!(cold(&short).is_err());
}
