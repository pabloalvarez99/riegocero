//! Run the engine for every station night prepared by `scripts/verify_frost.py prepare`.
//!
//! Each station directory holds `terrain.bin` (little-endian: u32 nx, u32 ny, f32 cell_m,
//! f32 reference elevation, then nx*ny f32 elevations; the station is at the centre cell) and
//! `forecast.csv` (`night,hour,air_c,dew_c,wind_ms,cloud,solar_w_m2`, one row per hour, grouped by
//! night; hours below zero are the ones before dusk).
//! Writes `physics.csv`: `night,hour,cooling_k,depth_m,soil_10cm_c`.

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use riegocero_frost::{Hour, Night, Terrain, physics};

type Result<T> = std::result::Result<T, Box<dyn std::error::Error + Send + Sync>>;

fn terrain(path: &Path) -> Result<(Terrain, f64)> {
    let bytes = fs::read(path)?;
    let word = |i: usize| -> Result<[u8; 4]> {
        Ok(bytes
            .get(4 * i..4 * i + 4)
            .ok_or("short terrain")?
            .try_into()?)
    };
    let nx = u32::from_le_bytes(word(0)?) as usize;
    let ny = u32::from_le_bytes(word(1)?) as usize;
    let cell = f32::from_le_bytes(word(2)?);
    let reference = f32::from_le_bytes(word(3)?);
    let elevation = (0..nx * ny)
        .map(|i| word(4 + i).map(f32::from_le_bytes))
        .collect::<Result<Vec<_>>>()?;
    Ok((
        Terrain::new(nx, ny, f64::from(cell), elevation)?,
        f64::from(reference),
    ))
}

fn station(dir: &Path) -> Result<usize> {
    let (ground, reference) = terrain(&dir.join("terrain.bin"))?;
    let centre = ground
        .index(ground.nx() / 2, ground.ny() / 2)
        .ok_or("empty grid")?;
    let text = fs::read_to_string(dir.join("forecast.csv"))?;
    let mut nights: Vec<(&str, Vec<Hour>, Vec<Hour>)> = Vec::new();
    for line in text.lines().skip(1) {
        let mut fields = line.split(',');
        let night = fields.next().ok_or("empty row")?;
        let index: i32 = fields.next().ok_or("short row")?.parse()?;
        let mut value = || -> Result<f64> { Ok(fields.next().ok_or("short row")?.parse()?) };
        let hour = Hour {
            air_c: value()?,
            dew_c: value()?,
            wind_ms: value()?,
            cloud: value()?,
            solar_w_m2: value()?,
        };
        if nights.last().is_none_or(|(last, _, _)| *last != night) {
            nights.push((night, Vec::new(), Vec::new()));
        }
        if let Some((_, before, hours)) = nights.last_mut() {
            if index < 0 { before } else { hours }.push(hour);
        }
    }
    let mut out = String::from("night,hour,cooling_k,depth_m,soil_10cm_c\n");
    for (name, before, hours) in &nights {
        let input = Night {
            terrain: ground.clone(),
            before: before.clone(),
            hours: hours.clone(),
            reference_elevation_m: reference,
        };
        let mut index = 0;
        physics(&input, 3600.0, |s| {
            out.push_str(&format!(
                "{name},{index},{:.3},{:.3},{:.2}\n",
                s.cooling_k, s.cold_depth_m[centre], s.soil_10cm_c
            ));
            index += 1;
        })?;
    }
    fs::File::create(dir.join("physics.csv"))?.write_all(out.as_bytes())?;
    Ok(nights.len())
}

fn main() -> Result<()> {
    let root = PathBuf::from(std::env::args().nth(1).ok_or("usage: station_nights DIR")?);
    let mut pending: Vec<PathBuf> = fs::read_dir(&root)?
        .map(|e| e.map(|e| e.path()))
        .collect::<std::io::Result<_>>()?;
    pending.retain(|p| p.join("forecast.csv").exists());
    pending.sort();
    // Never more than five: the machines this runs on are shared.
    let threads = std::thread::available_parallelism()
        .map_or(1, usize::from)
        .min(5);
    let queue = Mutex::new(pending);
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                loop {
                    let Some(dir) = queue.lock().ok().and_then(|mut q| q.pop()) else {
                        return;
                    };
                    match station(&dir) {
                        Ok(n) => println!("{}: {n} nights", dir.display()),
                        Err(e) => eprintln!("{}: {e}", dir.display()),
                    }
                }
            });
        }
    });
    Ok(())
}
