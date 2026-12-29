//! The engines as the page calls them: flat arrays of `f64`, where NaN means "not known".
//!
//! No JSON and no generated glue. The page parses its files and fills the slots below;
//! [`water`] is plain Rust, and [`ffi`] is the only place that touches raw pointers.

pub mod cold;
mod ffi;

use riegocero_water::{Crop, Day, Flow, Request, Soil, Stage, System, plan};

/// Input slots of [`water`], in order:
/// latitude_deg, elevation_m, day_of_year, tmin_c, tmax_c, dew_c, rh_max, rh_min, wind_ms,
/// wind_height_m, solar_mj_m2, stage (0 initial .. 3 late), system (0 drip, 1 micro,
/// 2 sprinkler, 3 furrow), litres_per_hour, emitter_spacing_m, line_spacing_m, mm_per_hour,
/// soil (0 sand .. 6 clay), days_since_irrigation, rain_mm, rain_forecast_mm,
/// rain_chance_pct, owed_mm, recent_etc_mm.
pub const WATER_IN: usize = 24;

/// Output slots of [`water`]: gross low, mid, high (mm); minutes low, mid, high; ET0 mid;
/// ETc mid; pulses to divide today's water into; missing as a bit set in the
/// order of [`MISSING`]; fits in a day (0 or 1); demand cut to what the root
/// zone holds (0 or 1); shortfall larger than today's water (0 or 1);
/// Kc mid; net mm put back today, mid; efficiency mid (NaN without a system);
/// net mm short, mid; how far the figure may be off, percent; wait for rain
/// (0 or 1); the real use is more than a day of the system gives (0 or 1).
pub const WATER_OUT: usize = 21;

/// Names of the bits of the last output slot.
pub const MISSING: [&str; 6] = ["humidity", "wind", "solar", "system", "flow", "soil"];

/// An input the engine cannot use. The page does not guess which; it shows that it failed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Refused;

fn known(v: f64) -> Option<f64> {
    (!v.is_nan()).then_some(v)
}

/// A whole number that indexes `table`, or `None` for NaN.
fn pick<T: Copy>(v: f64, table: &[T]) -> Result<Option<T>, Refused> {
    let Some(v) = known(v) else { return Ok(None) };
    let found = table.iter().enumerate().find(|(i, _)| *i as f64 == v);
    found.map(|(_, t)| Some(*t)).ok_or(Refused)
}

fn whole(v: f64) -> Result<u32, Refused> {
    ((0.0..=1000.0).contains(&v) && v.fract() == 0.0)
        .then_some(v as u32)
        .ok_or(Refused)
}

/// The irrigation dose for one request, or `Err` when an input cannot be used.
pub fn water(input: &[f64; WATER_IN], crop_id: &str) -> Result<[f64; WATER_OUT], Refused> {
    let [
        latitude_deg,
        elevation_m,
        day_of_year,
        tmin_c,
        tmax_c,
        dew_c,
        rh_max,
        rh_min,
        wind_ms,
        wind_height_m,
        solar,
        stage,
        system,
        litres_per_hour,
        emitter_spacing_m,
        line_spacing_m,
        mm_per_hour,
        soil,
        days,
        rain_mm,
        rain_forecast_mm,
        rain_chance_pct,
        owed_mm,
        recent_etc_mm,
    ] = *input;
    let flow = match (known(mm_per_hour), known(litres_per_hour)) {
        (Some(rate), _) => Some(Flow::MmPerHour(rate)),
        // Emitters without their spacing say nothing about millimetres.
        (None, Some(litres_per_hour))
            if !emitter_spacing_m.is_nan() && !line_spacing_m.is_nan() =>
        {
            Some(Flow::Emitters {
                litres_per_hour,
                emitter_spacing_m,
                line_spacing_m,
            })
        }
        _ => None,
    };
    let stages = [Stage::Initial, Stage::Development, Stage::Mid, Stage::Late];
    let systems = [
        System::Drip,
        System::Micro,
        System::Sprinkler,
        System::Furrow,
    ];
    let soils = [
        Soil::Sand,
        Soil::LoamySand,
        Soil::SandyLoam,
        Soil::Loam,
        Soil::SiltLoam,
        Soil::ClayLoam,
        Soil::Clay,
    ];
    let result = plan(&Request {
        day: Day {
            latitude_deg,
            elevation_m,
            day_of_year: whole(day_of_year)?,
            tmin_c,
            tmax_c,
            dew_c: known(dew_c),
            rh_max: known(rh_max),
            rh_min: known(rh_min),
            wind_ms: known(wind_ms),
            wind_height_m,
            solar_mj_m2: known(solar),
        },
        crop: Crop::from_id(crop_id).ok_or(Refused)?,
        stage: pick(stage, &stages)?.ok_or(Refused)?,
        system: pick(system, &systems)?,
        flow,
        soil: pick(soil, &soils)?,
        days_since_irrigation: whole(days)?,
        rain_mm,
        rain_forecast_mm: known(rain_forecast_mm),
        rain_chance_pct: known(rain_chance_pct),
        owed_mm: known(owed_mm),
        recent_etc_mm: known(recent_etc_mm),
    })
    .map_err(|_| Refused)?;
    let three =
        |r: Option<riegocero_water::Range>| r.map_or([f64::NAN; 3], |r| [r.low, r.mid, r.high]);
    let [g0, g1, g2] = three(result.gross_mm);
    let [m0, m1, m2] = three(result.minutes);
    let missing = result.missing.iter().fold(0u32, |set, m| {
        let bit = MISSING.iter().position(|name| *name == m.code());
        set | bit.map_or(0, |b| 1 << b)
    });
    Ok([
        g0,
        g1,
        g2,
        m0,
        m1,
        m2,
        result.et0_mm.mid,
        result.etc_mm.mid,
        f64::from(result.pulses),
        f64::from(missing),
        f64::from(u8::from(result.fits)),
        f64::from(u8::from(result.capped)),
        f64::from(u8::from(result.partial)),
        result.kc.mid,
        result.today_mm.mid,
        result.efficiency.unwrap_or(f64::NAN),
        result.net_mm.mid,
        riegocero_water::ERROR_PCT,
        f64::from(u8::from(result.wait)),
        f64::from(u8::from(result.falls_short)),
        result.holds_days,
    ])
}
