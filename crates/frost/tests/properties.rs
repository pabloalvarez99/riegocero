//! Invariant 10 of `docs/invariants.md`, and continuity, over random short nights.

use proptest::prelude::*;
use proptest::test_runner::{RngSeed, TestCaseError, TestRunner};
use std::cell::Cell;

use riegocero_frost::{Hour, Night, Terrain, physics};

fn config(fast: u32) -> ProptestConfig {
    let times: u32 = std::env::var("PROPERTIES_TIMES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1);
    ProptestConfig {
        cases: fast * times,
        failure_persistence: None,
        rng_seed: if times == 1 {
            RngSeed::Fixed(20_261_229)
        } else {
            RngSeed::Random
        },
        ..ProptestConfig::default()
    }
}

fn hour() -> impl Strategy<Value = Hour> {
    (-8.0..20.0f64, 0.0..15.0f64, 0.0..8.0f64, 0.0..1.0f64).prop_map(|(air, dry, wind, cloud)| {
        Hour {
            air_c: air,
            dew_c: air - dry,
            wind_ms: wind,
            cloud,
            solar_w_m2: 0.0,
        }
    })
}

fn hours() -> impl Strategy<Value = Vec<Hour>> {
    proptest::collection::vec(hour(), 2..6)
}

/// Ground temperature and how far under the air it is, at every frame, with the air and its dew
/// point shifted by `by`.
fn ground(hours: &[Hour], by: f64) -> Vec<(f64, f64)> {
    let night = Night {
        terrain: Terrain::new(
            3,
            3,
            60.0,
            vec![9.0, 8.0, 7.0, 6.0, 5.0, 4.0, 3.0, 2.0, 1.0],
        )
        .unwrap(),
        before: Vec::new(),
        hours: hours
            .iter()
            .map(|h| Hour {
                air_c: h.air_c + by,
                dew_c: h.dew_c + by,
                ..*h
            })
            .collect(),
        reference_elevation_m: 5.0,
    };
    let mut out = Vec::new();
    physics(&night, 1800.0, |s| {
        out.push((s.forecast_c - s.cooling_k, s.cooling_k))
    })
    .unwrap();
    out
}

/// Runs a property and says, for each of its checks, in how many cases it really had something to
/// compare. A check that almost never does proves nothing: under one case in twenty it fails.
fn check<S: Strategy, const N: usize>(
    test: &str,
    fast: u32,
    names: [&str; N],
    strategy: S,
    case: impl Fn(S::Value) -> Result<[bool; N], TestCaseError>,
) {
    let seen = Cell::new(0u64);
    let hits: [Cell<u64>; N] = std::array::from_fn(|_| Cell::new(0));
    let outcome = TestRunner::new(config(fast)).run(&strategy, |value| {
        let reached = case(value)?;
        seen.set(seen.get() + 1);
        for (hit, yes) in hits.iter().zip(reached) {
            hit.set(hit.get() + u64::from(yes));
        }
        Ok(())
    });
    if let Err(e) = outcome {
        panic!("{e}");
    }
    for (name, hit) in names.iter().zip(&hits) {
        println!("REACH {test} {name} {}/{}", hit.get(), seen.get());
        assert!(
            hit.get() * 20 >= seen.get(),
            "{test}: the check of {name} ran in {} of {} cases",
            hit.get(),
            seen.get()
        );
    }
}

/// The ground was under the air somewhere: otherwise only the air is being compared.
fn cooled(frames: &[(f64, f64)]) -> bool {
    frames.iter().any(|f| f.1 > 0.0)
}

#[test]
fn inv10_colder_air_never_gives_warmer_ground() {
    check(
        "inv10",
        64,
        ["cooled ground"],
        (hours(), 0.1..10.0f64),
        |(h, by)| {
            let (now, cold) = (ground(&h, 0.0), ground(&h, -by));
            for (i, (now, cold)) in now.iter().zip(&cold).enumerate() {
                prop_assert!(cold.0 <= now.0 + 1e-6, "frame {i}: {} -> {}", now.0, cold.0);
            }
            Ok([cooled(&now)])
        },
    );
}

#[test]
fn continuity_a_tenth_of_a_degree_of_air_moves_the_ground_a_little() {
    check("continuity_ground", 64, ["cooled ground"], hours(), |h| {
        let (a, b) = (ground(&h, 0.0), ground(&h, -0.1));
        for (i, (a, b)) in a.iter().zip(&b).enumerate() {
            prop_assert!((a.0 - b.0).abs() <= 0.5, "frame {i}: {} -> {}", a.0, b.0);
        }
        Ok([cooled(&a)])
    });
}
