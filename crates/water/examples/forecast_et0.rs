//! How far is the ET0 the card uses from what the station then measured?
//!
//! Compares, on the same station days:
//! - ET0 from the forecast made the day before,
//! - the simple alternative: the station's mean for that month in 2022-2023
//!   (a table on the wall),
//! - one day's forecast times `n` against the `n` days actually elapsed.
//!
//! ```text
//! cargo run --release -p riegocero-water --example forecast_et0 -- data
//! ```
//! Needs `scripts/fetch_daily.py` and `scripts/fetch_forecast_daily.py`.

mod stations;

use std::collections::BTreeMap;
use std::error::Error;
use std::path::Path;

use riegocero_water::{Day, et0};

const STATIONS: [&str; 6] = ["TLH", "PICHA", "RPL", "INIA305", "INIA319", "INIA66"];

fn quantile(sorted: &[f64], q: f64) -> f64 {
    sorted[((sorted.len() - 1) as f64 * q).round() as usize]
}

/// `pairs` are (estimate, truth).
fn summary(pairs: &[(f64, f64)]) -> String {
    let n = pairs.len() as f64;
    let bias = pairs.iter().map(|(e, t)| e - t).sum::<f64>() / n;
    let mae = pairs.iter().map(|(e, t)| (e - t).abs()).sum::<f64>() / n;
    let mut ratio: Vec<f64> = pairs.iter().map(|(e, t)| t / e).collect();
    ratio.sort_by(f64::total_cmp);
    format!(
        "n {:>5}  bias {bias:+.2}  mae {mae:.2}  truth/estimate p10 {:.2} p50 {:.2} p90 {:.2}",
        pairs.len(),
        quantile(&ratio, 0.1),
        quantile(&ratio, 0.5),
        quantile(&ratio, 0.9)
    )
}

fn main() -> Result<(), Box<dyn Error>> {
    let root = std::env::args().nth(1).ok_or("give the data directory")?;
    let root = Path::new(&root);
    let mut all_forecast = Vec::new();
    let mut all_table = Vec::new();
    let mut spans: BTreeMap<usize, Vec<(f64, f64)>> = BTreeMap::new();

    for code in STATIONS {
        let station = stations::load(root, code)?;
        let observed: BTreeMap<&str, f64> = station
            .days
            .iter()
            .filter_map(|(date, full)| Some((date.as_str(), et0(full).ok()?.mm.mid)))
            .collect();
        // Month means from years the forecast comparison does not touch.
        let mut months: BTreeMap<&str, (f64, f64)> = BTreeMap::new();
        for (date, value) in &observed {
            if *date < "2024" {
                let m = months.entry(&date[5..7]).or_default();
                m.0 += value;
                m.1 += 1.0;
            }
        }

        let text = std::fs::read_to_string(root.join(format!("forecast-daily/{code}.csv")))?;
        let mut ahead: Vec<(&str, f64, f64)> = Vec::new();
        for line in text.lines().skip(1) {
            let f: Vec<&str> = line.split(',').collect();
            let Some(&truth) = observed.get(f[0]) else {
                continue;
            };
            let number = |i: usize| f[i].parse::<f64>();
            let day = Day {
                tmin_c: number(1)?,
                tmax_c: number(2)?,
                dew_c: Some(number(3)?),
                rh_max: None,
                rh_min: None,
                wind_ms: Some(number(4)?),
                wind_height_m: 10.0,
                solar_mj_m2: Some(number(5)?),
                ..station.days[f[0]]
            };
            let estimate = et0(&day)?.mm.mid;
            if let Some((sum, n)) = months.get(&f[0][5..7]) {
                all_forecast.push((estimate, truth));
                all_table.push((sum / n, truth));
                ahead.push((f[0], estimate, truth));
            }
        }
        for n in [1usize, 3, 7] {
            for window in ahead.windows(n) {
                // Only runs of consecutive calendar days.
                let first = stations::day_number(window[0].0).ok_or("date")?;
                let last = stations::day_number(window[n - 1].0).ok_or("date")?;
                if last - first != n as i64 - 1 {
                    continue;
                }
                let truth: f64 = window.iter().map(|w| w.2).sum();
                let estimate = window[n - 1].1 * n as f64;
                spans.entry(n).or_default().push((estimate, truth));
            }
        }
    }

    println!("ET0 of one day, mm");
    println!("  day-ahead forecast  {}", summary(&all_forecast));
    println!("  month table         {}", summary(&all_table));
    println!("today's forecast times n against the last n days, mm");
    for (n, pairs) in spans {
        println!("  n = {n}               {}", summary(&pairs));
    }
    Ok(())
}
