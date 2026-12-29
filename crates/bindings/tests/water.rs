use riegocero_bindings::{MISSING, WATER_IN, water};

const N: f64 = f64::NAN;

/// The request that `web/tests/wasm.test.ts` also makes.
const INPUT: [f64; WATER_IN] = [
    -30.6, 250.0, 10.0, 12.0, 29.0, 11.0, N, N, 2.0, 2.0, N, 2.0, 0.0, 4.0, 1.0, 3.0, N, N, 2.0,
    0.0, N, N, N, N,
];

#[test]
fn native_result_matches_the_recorded_one() {
    let out = water(&INPUT, "table_grape").unwrap();
    let recorded = include_str!("water.golden").split_whitespace();
    let bits: Vec<String> = out
        .iter()
        .map(|v| format!("{:016x}", v.to_bits()))
        .collect();
    assert_eq!(bits, recorded.collect::<Vec<_>>(), "{out:?}");
}

#[test]
fn what_is_missing_is_named() {
    let out = water(&INPUT, "table_grape").unwrap();
    let set = out[9] as u32;
    let names: Vec<&str> = (0..6)
        .filter(|b| set & (1 << b) != 0)
        .map(|b| MISSING[b])
        .collect();
    assert_eq!(names, ["solar", "soil"]);
}

#[test]
fn without_a_system_there_are_no_millimetres_to_invent() {
    let mut input = INPUT;
    input[12] = N;
    let out = water(&input, "table_grape").unwrap();
    assert!(out[..6].iter().all(|v| v.is_nan()));
}

#[test]
fn unusable_input_is_refused() {
    assert!(water(&INPUT, "no_such_crop").is_err());
    let mut input = INPUT;
    input[11] = 9.0;
    assert!(water(&input, "table_grape").is_err());
    input = INPUT;
    input[3] = N;
    assert!(water(&input, "table_grape").is_err());
}
