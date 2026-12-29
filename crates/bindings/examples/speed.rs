//! One heavy call of the page, once, for `scripts/speed.py` to count its instructions.
//! `speed <name> 1` runs it; `speed <name> 0` only prepares its inputs.

use riegocero_bindings::cold::cold;
use riegocero_bindings::{WATER_IN, water};
use std::hint::black_box;

/// A night on a grid the size of the one the page replays: 200 x 140 at 60 m, a valley
/// falling to the south, 15 hourly steps.
fn night() -> Vec<f64> {
    let (nx, ny, hours) = (200usize, 140usize, 16usize);
    let mut v = vec![nx as f64, ny as f64, 60.0, 300.0, hours as f64];
    for h in 0..hours {
        v.extend([10.0 - 0.5 * h as f64, -1.0, 1.0, 0.1]);
    }
    for y in 0..ny {
        for x in 0..nx {
            v.push(200.0 + 4.0 * (x as f64 - 100.0).abs() - 0.5 * y as f64);
        }
    }
    v
}

/// The crop's use on each of 200 days gone, as the page asks for it one by one.
fn season() -> Vec<[f64; WATER_IN]> {
    const N: f64 = f64::NAN;
    (0..200)
        .map(|d| {
            let mut day = [
                -30.6, 250.0, 0.0, 12.0, 29.0, 11.0, N, N, 2.0, 2.0, N, 2.0, 0.0, 4.0, 1.0, 3.0, N,
                N, 2.0, 0.0, N, N, N, N,
            ];
            day[2] = f64::from(d + 1);
            day
        })
        .collect()
}

fn main() {
    let mut args = std::env::args().skip(1);
    let name = args.next().expect("function name");
    let run = args.next().as_deref() == Some("1");
    match name.as_str() {
        "cold" => {
            let input = black_box(night());
            if run {
                black_box(cold(&input).expect("a usable night"));
            }
        }
        "water" => {
            let days = black_box(season());
            if run {
                for day in &days {
                    black_box(water(day, "table_grape").expect("a usable day"));
                }
            }
        }
        other => panic!("no function {other}"),
    }
}
