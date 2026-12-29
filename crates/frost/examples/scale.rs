//! Time one 15 hour night against grid size: `cargo run --release -p riegocero-frost --example scale`.
//! Peak memory is read from /proc on Linux, so run one size per process: `--example scale -- 200`.

use std::time::Instant;

use riegocero_frost::{Hour, Night, Terrain, physics};

fn peak_mib() -> Option<f64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status.lines().find(|l| l.starts_with("VmHWM:"))?;
    Some(line.split_whitespace().nth(1)?.parse::<f64>().ok()? / 1024.0)
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let n: usize = std::env::args().nth(1).map_or(Ok(200), |a| a.parse())?;
    // A side valley joining a main one, so the flow is two dimensional. 20 km across.
    let cell = 20_000.0 / n as f64;
    let elevation = (0..n * n)
        .map(|i| {
            let (x, y) = ((i % n) as f64 * cell, (i / n) as f64 * cell);
            let main = 0.08 * (x - 10_000.0).abs() + 0.01 * (20_000.0 - y);
            let side = 0.12 * (y - 7_000.0).abs() + 0.02 * (10_000.0 - x).abs();
            main.min(side) as f32
        })
        .collect();
    let night = Night {
        before: Vec::new(),
        terrain: Terrain::new(n, n, cell, elevation)?,
        hours: (0..16)
            .map(|h| Hour {
                air_c: 10.0 - 0.5 * f64::from(h),
                dew_c: -1.0,
                wind_ms: 1.0,
                solar_w_m2: 0.0,
                cloud: 0.1,
            })
            .collect(),
        reference_elevation_m: 300.0,
    };
    let start = Instant::now();
    let mut frames = 0;
    physics(&night, 1800.0, |_| frames += 1)?;
    println!(
        "{n}x{n} cells of {cell:.0} m: {:.2} s, {frames} frames, peak {:.0} MiB",
        start.elapsed().as_secs_f64(),
        peak_mib().unwrap_or(f64::NAN)
    );
    Ok(())
}
