//! Measures `water` on real station days.
//!
//! Input: the CSV files written by `scripts/fetch_daily.py`, plus the station
//! list. Two questions: does our ET0 agree with the one the network computes,
//! and does the range given for missing inputs contain the full-data value?
//!
//! ```text
//! cargo run --release -p riegocero-water --example station_et0 -- data
//! ```

use std::collections::BTreeMap;
use std::error::Error;
use std::fs;
use std::path::Path;

use riegocero_water::{Day, et0};

#[derive(Default, Clone, Copy)]
struct Reading {
    min: f64,
    mean: f64,
    max: f64,
    height: f64,
}

fn day_of_year(date: &str) -> Option<u32> {
    let mut parts = date.split('-').map(str::parse::<u32>);
    let (y, m, d) = (
        parts.next()?.ok()?,
        parts.next()?.ok()?,
        parts.next()?.ok()?,
    );
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let before = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    Some(before.get(m as usize - 1)? + d + u32::from(leap && m > 2))
}

fn quantile(sorted: &[f64], q: f64) -> f64 {
    sorted[((sorted.len() - 1) as f64 * q).round() as usize]
}

/// Bias, mean absolute error and the 10th and 90th percentile of the errors.
fn summary(mut errors: Vec<f64>) -> String {
    errors.sort_by(f64::total_cmp);
    let n = errors.len() as f64;
    let bias = errors.iter().sum::<f64>() / n;
    let mae = errors.iter().map(|e| e.abs()).sum::<f64>() / n;
    format!(
        "bias {bias:+.2}  mae {mae:.2}  p10 {:+.2}  p90 {:+.2}",
        quantile(&errors, 0.1),
        quantile(&errors, 0.9)
    )
}

#[derive(Default)]
struct Case {
    errors: Vec<f64>,
    covered: usize,
    width: f64,
}

fn main() -> Result<(), Box<dyn Error>> {
    let root = std::env::args().nth(1).ok_or("give the data directory")?;
    let root = Path::new(&root);
    let stations = fs::read_to_string(root.join("ceaza/stations.csv"))?;
    // The stand-in ranges were fitted on the first group only.
    for (group, codes) in [
        ("fitted", ["TLH", "RPL", "INIA66"]),
        ("held out", ["PICHA", "INIA305", "INIA319"]),
    ] {
        println!("== {group}: {}", codes.join(" "));
        report(root, &stations, &codes)?;
    }
    Ok(())
}

fn report(root: &Path, stations: &str, codes: &[&str]) -> Result<(), Box<dyn Error>> {
    let names = [
        "all inputs",
        "no solar",
        "no wind",
        "no humidity",
        "temperature only",
    ];
    let mut against_network = Vec::new();
    let mut cases: [Case; 5] = Default::default();

    for &code in codes {
        let station: Vec<&str> = stations
            .lines()
            .map(|l| l.split(',').collect::<Vec<_>>())
            .find(|r| r[0] == code)
            .ok_or("station not listed")?;
        let latitude: f64 = station[2].parse()?;
        let elevation: f64 = station[4].parse()?;

        let mut days: BTreeMap<String, BTreeMap<String, Reading>> = BTreeMap::new();
        for line in fs::read_to_string(root.join(format!("daily/{code}.csv")))?
            .lines()
            .skip(1)
        {
            let f: Vec<&str> = line.split(',').collect();
            let number = |i: usize| f[i].parse::<f64>().ok();
            // Days with less than 90% of their records are left out.
            let (Some(min), Some(mean), Some(max), Some(cover), Some(height)) =
                (number(2), number(3), number(4), number(5), number(6))
            else {
                continue;
            };
            if cover >= 90.0 {
                let reading = Reading {
                    min,
                    mean,
                    max,
                    height,
                };
                days.entry(f[0].to_string())
                    .or_default()
                    .insert(f[1].to_string(), reading);
            }
        }

        for (date, values) in &days {
            let (Some(ta), Some(rh), Some(wind), Some(rs)) = (
                values.get("ta"),
                values.get("rh"),
                values.get("wind"),
                values.get("rs"),
            ) else {
                continue;
            };
            let full = Day {
                latitude_deg: latitude,
                elevation_m: elevation,
                day_of_year: day_of_year(date).ok_or("bad date")?,
                tmin_c: ta.min,
                tmax_c: ta.max,
                dew_c: None,
                rh_max: Some(rh.max.min(100.0)),
                rh_min: Some(rh.min.max(0.0)),
                wind_ms: Some(wind.mean),
                wind_height_m: wind.height,
                // Mean W/m2 over 24 h to MJ/m2.
                solar_mj_m2: Some(rs.mean * 0.0864),
            };
            // A broken sensor shows up as an impossible value: skip the day.
            let Ok(reference) = et0(&full) else { continue };
            let reference = reference.mm.mid;
            if let Some(network) = values.get("et0")
                && network.mean > 0.0
            {
                against_network.push(reference - network.mean);
            }
            let variants = [
                full,
                Day {
                    solar_mj_m2: None,
                    ..full
                },
                Day {
                    wind_ms: None,
                    ..full
                },
                Day {
                    rh_max: None,
                    rh_min: None,
                    ..full
                },
                Day {
                    solar_mj_m2: None,
                    wind_ms: None,
                    rh_max: None,
                    rh_min: None,
                    ..full
                },
            ];
            for (case, day) in cases.iter_mut().zip(variants) {
                let got = et0(&day)?.mm;
                case.errors.push(got.mid - reference);
                case.covered += usize::from(got.low <= reference && reference <= got.high);
                case.width += got.high - got.low;
            }
        }
    }

    println!(
        "ours minus network ET0, mm/day, {} station days",
        against_network.len()
    );
    println!("  {}", summary(against_network));
    println!("central value minus full-data value, mm/day");
    for (name, case) in names.iter().zip(cases) {
        let n = case.errors.len() as f64;
        println!(
            "  {name:<17} {}  in range {:>3.0}%  mean width {:.2}",
            summary(case.errors),
            100.0 * case.covered as f64 / n,
            case.width / n
        );
    }
    Ok(())
}
