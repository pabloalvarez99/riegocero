use riegocero_frost::{Hour, Night, Terrain, physics};

fn valley() -> Terrain {
    // A V-shaped valley falling gently to the south, 100 m cells.
    let (nx, ny) = (41, 60);
    let z = (0..nx * ny)
        .map(|i| {
            let (x, y) = ((i % nx) as f32 - 20.0, (i / nx) as f32);
            100.0 + 8.0 * x.abs() - 0.5 * y
        })
        .collect();
    Terrain::new(nx, ny, 100.0, z).unwrap()
}

fn night(wind_ms: f64, cloud: f64) -> Night {
    let hours = (0..14)
        .map(|h| Hour {
            air_c: 9.0 - 0.4 * f64::from(h),
            dew_c: -1.0,
            wind_ms,
            cloud,
            solar_w_m2: 0.0,
        })
        .collect();
    Night {
        terrain: valley(),
        before: Vec::new(),
        hours,
        reference_elevation_m: 200.0,
    }
}

fn last(night: &Night) -> (f64, Vec<f32>) {
    let mut out = None;
    physics(night, 3600.0, |s| out = Some((s.cooling_k, s.cold_depth_m))).unwrap();
    out.unwrap()
}

#[test]
fn cold_air_gathers_on_the_valley_floor() {
    let (cooling, depth) = last(&night(0.5, 0.0));
    assert!(cooling > 1.5, "{cooling}");
    let row = 30 * 41;
    let (floor, ridge) = (depth[row + 20], depth[row + 2]);
    assert!(
        floor > 20.0 && floor > 5.0 * ridge,
        "floor {floor} ridge {ridge}"
    );
}

#[test]
fn a_windy_overcast_night_cools_and_pools_less() {
    let (clear, pooled) = last(&night(0.5, 0.0));
    let (covered, mixed) = last(&night(6.0, 1.0));
    assert!(covered < 0.5 * clear, "{covered} vs {clear}");
    let at = 30 * 41 + 20;
    assert!(
        mixed[at] < 0.5 * pooled[at],
        "{} vs {}",
        mixed[at],
        pooled[at]
    );
}

#[test]
fn frames_are_regular_repeatable_and_bad_input_is_refused() {
    let input = night(1.0, 0.2);
    let run = || {
        let mut frames = Vec::new();
        physics(&input, 1800.0, |s| frames.push((s.t_s, s.cold_depth_m))).unwrap();
        frames
    };
    let first = run();
    assert_eq!(first.len(), 27);
    assert!(
        first
            .iter()
            .enumerate()
            .all(|(i, f)| f.0 == 1800.0 * i as f64)
    );
    assert_eq!(first, run());
    let mut bad = night(1.0, 0.2);
    bad.hours[3].dew_c = f64::NAN;
    assert!(physics(&bad, 1800.0, |_| {}).is_err());
}

#[test]
fn a_sunny_day_before_leaves_the_ground_warmer_and_sunrise_ends_the_cooling() {
    let cold_start = night(1.0, 0.0);
    let mut sunny = cold_start.clone();
    sunny.before = (0..48)
        .map(|h| Hour {
            solar_w_m2: if (14..23).contains(&(h % 24)) {
                600.0
            } else {
                0.0
            },
            ..cold_start.hours[0]
        })
        .collect();
    let soil = |night: &Night| {
        let mut out = Vec::new();
        physics(night, 3600.0, |s| out.push((s.soil_10cm_c, s.cooling_k))).unwrap();
        out
    };
    let (without, with) = (soil(&cold_start), soil(&sunny));
    assert!(with[0].0 > without[0].0 + 2.0, "{with:?}\n{without:?}");
    assert!(with[8].1 < without[8].1, "{with:?}\n{without:?}");
    for h in &mut sunny.hours[10..] {
        h.solar_w_m2 = 500.0;
    }
    let risen = soil(&sunny);
    assert!(
        risen[9].1 > 1.0 && risen[13].1 < 0.5 * risen[9].1,
        "{risen:?}"
    );
}
