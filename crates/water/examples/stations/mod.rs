//! Station days as written by `scripts/fetch_daily.py`.

use std::collections::BTreeMap;
use std::error::Error;
use std::fs;
use std::path::Path;

use riegocero_water::Day;

#[derive(Default, Clone, Copy)]
struct Reading {
    min: f64,
    mean: f64,
    max: f64,
    height: f64,
}

pub struct Station {
    /// Days with temperature, humidity, wind and radiation, by date.
    pub days: BTreeMap<String, Day>,
    /// The network's own ET0, where it has one.
    pub network_et0: BTreeMap<String, f64>,
}

fn parts(date: &str) -> Option<(u32, u32, u32)> {
    let mut p = date.split('-').map(str::parse::<u32>);
    Some((p.next()?.ok()?, p.next()?.ok()?, p.next()?.ok()?))
}

fn day_of_year(date: &str) -> Option<u32> {
    let (y, m, d) = parts(date)?;
    let leap = y % 4 == 0 && (y % 100 != 0 || y % 400 == 0);
    let before = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
    Some(before.get(m as usize - 1)? + d + u32::from(leap && m > 2))
}

/// A count of days, to tell whether two dates are consecutive.
/// Used by the forecast comparison only.
#[allow(dead_code)]
pub fn day_number(date: &str) -> Option<i64> {
    let (y, _, _) = parts(date)?;
    let before = i64::from(y - 1);
    Some(before * 365 + before / 4 - before / 100 + before / 400 + i64::from(day_of_year(date)?))
}

/// `root` is the data directory outside the repository.
pub fn load(root: &Path, code: &str) -> Result<Station, Box<dyn Error>> {
    let list = fs::read_to_string(root.join("ceaza/stations.csv"))?;
    let row: Vec<&str> = list
        .lines()
        .map(|l| l.split(',').collect::<Vec<_>>())
        .find(|r| r[0] == code)
        .ok_or("station not listed")?;
    let latitude: f64 = row[2].parse()?;
    let elevation: f64 = row[4].parse()?;

    let mut readings: BTreeMap<String, BTreeMap<String, Reading>> = BTreeMap::new();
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
            readings
                .entry(f[0].to_string())
                .or_default()
                .insert(f[1].to_string(), reading);
        }
    }

    let mut station = Station {
        days: BTreeMap::new(),
        network_et0: BTreeMap::new(),
    };
    for (date, values) in readings {
        let (Some(ta), Some(rh), Some(wind), Some(rs)) = (
            values.get("ta"),
            values.get("rh"),
            values.get("wind"),
            values.get("rs"),
        ) else {
            continue;
        };
        if let Some(network) = values.get("et0")
            && network.mean > 0.0
        {
            station.network_et0.insert(date.clone(), network.mean);
        }
        let day = Day {
            latitude_deg: latitude,
            elevation_m: elevation,
            day_of_year: day_of_year(&date).ok_or("bad date")?,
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
        station.days.insert(date, day);
    }
    Ok(station)
}
