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
        })
        .collect();
    Night {
        terrain: valley(),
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
