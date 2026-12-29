//! Measures `water` on real station days.
//!
//! Input: the CSV files written by `scripts/fetch_daily.py`, plus the station
//! list. Two questions: does our ET0 agree with the one the network computes,
//! and does the range given for missing inputs contain the full-data value?
//!
//! ```text
//! cargo run --release -p riegocero-water --example station_et0 -- data
//! ```

mod stations;

use std::error::Error;
use std::path::Path;

use riegocero_water::{Day, et0};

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
    // The stand-in ranges were fitted on the first group only.
    for (group, codes) in [
        ("fitted", ["TLH", "RPL", "INIA66"]),
        ("held out", ["PICHA", "INIA305", "INIA319"]),
    ] {
        println!("== {group}: {}", codes.join(" "));
        report(root, &codes)?;
    }
    Ok(())
}

fn report(root: &Path, codes: &[&str]) -> Result<(), Box<dyn Error>> {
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
        let station = stations::load(root, code)?;
        for (date, &full) in &station.days {
            // A broken sensor shows up as an impossible value: skip the day.
            let Ok(reference) = et0(&full) else { continue };
            let reference = reference.mm.mid;
            if let Some(network) = station.network_et0.get(date) {
                against_network.push(reference - network);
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
