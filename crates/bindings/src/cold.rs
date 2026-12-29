//! Where the cold air collects during one night, on a grid coarse enough for a phone.

use riegocero_frost::{Hour, Night, Terrain, physics};

use crate::Refused;

/// Terrain cells merged per side before the engine runs.
pub const COARSEN: usize = 2;
/// Seconds between pictures.
pub const FRAME_S: f64 = 1800.0;
/// Input slots before the hourly forecast: nx, ny, cell_m, reference_elevation_m, hours.
pub const HEADER: usize = 5;

/// Size of one picture and how many there are, for a grid and a number of forecast hours.
pub fn shape(nx: usize, ny: usize, hours: usize) -> (usize, usize, usize) {
    let frames = (hours.saturating_sub(1) * 3600) / FRAME_S as usize + 1;
    (nx / COARSEN, ny / COARSEN, frames)
}

fn count(v: f64, max: usize) -> Result<usize, Refused> {
    (v >= 1.0 && v <= max as f64 && v.fract() == 0.0)
        .then_some(v as usize)
        .ok_or(Refused)
}

/// `input` is the [`HEADER`], then `air_c, dew_c, wind_ms, cloud` for every hour, then the
/// `nx * ny` terrain heights. Returns the depth of cold air in metres, every picture after
/// the other, each `nx/2 * ny/2` cells.
pub fn cold(input: &[f64]) -> Result<Vec<f64>, Refused> {
    let [nx, ny, cell_m, reference, hours] = *input.first_chunk::<HEADER>().ok_or(Refused)?;
    let (nx, ny, n) = (count(nx, 2000)?, count(ny, 2000)?, count(hours, 48)?);
    if input.len() != HEADER + 4 * n + nx * ny {
        return Err(Refused);
    }
    let (weather, dem) = input[HEADER..].split_at(4 * n);
    let hours = weather
        .as_chunks::<4>()
        .0
        .iter()
        .map(|h| Hour {
            air_c: h[0],
            dew_c: h[1],
            wind_ms: h[2],
            cloud: h[3],
            // The replayed night has no sunshine series.
            solar_w_m2: 0.0,
        })
        .collect();
    let (cnx, cny, frames) = shape(nx, ny, n);
    let mut coarse = Vec::with_capacity(cnx * cny);
    for y in 0..cny {
        for x in 0..cnx {
            let mut sum = 0.0;
            for dy in 0..COARSEN {
                for dx in 0..COARSEN {
                    sum += dem[(y * COARSEN + dy) * nx + x * COARSEN + dx];
                }
            }
            coarse.push((sum / (COARSEN * COARSEN) as f64) as f32);
        }
    }
    let night = Night {
        before: Vec::new(),
        terrain: Terrain::new(cnx, cny, cell_m * COARSEN as f64, coarse).map_err(|_| Refused)?,
        hours,
        reference_elevation_m: reference,
    };
    let mut out = Vec::with_capacity(frames * cnx * cny);
    physics(&night, FRAME_S, |s| {
        out.extend(s.cold_depth_m.iter().map(|&d| f64::from(d)));
    })
    .map_err(|_| Refused)?;
    Ok(out)
}
