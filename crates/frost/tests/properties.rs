//! Invariant 10 of `docs/invariants.md`, and continuity, over random short nights.

use proptest::prelude::*;
use proptest::test_runner::RngSeed;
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

/// Ground temperature at every frame, with the air and its dew point shifted by `by`.
fn ground(hours: &[Hour], by: f64) -> Vec<f64> {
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
    physics(&night, 1800.0, |s| out.push(s.forecast_c - s.cooling_k)).unwrap();
    out
}

proptest! {
    #![proptest_config(config(64))]

    #[test]
    fn inv10_colder_air_never_gives_warmer_ground(h in hours(), by in 0.1..10.0f64) {
        for (i, (now, cold)) in ground(&h, 0.0).iter().zip(ground(&h, -by)).enumerate() {
            prop_assert!(cold <= now + 1e-6, "frame {i}: {now} -> {cold}");
        }
    }

    #[test]
    fn continuity_a_tenth_of_a_degree_of_air_moves_the_ground_a_little(h in hours()) {
        for (i, (a, b)) in ground(&h, 0.0).iter().zip(ground(&h, -0.1)).enumerate() {
            prop_assert!((a - b).abs() <= 0.5, "frame {i}: {a} -> {b}");
        }
    }
}
