//! Daily reference evapotranspiration, FAO-56 Penman-Monteith (equation 6).
//! <https://www.fao.org/4/x0490e/x0490e00.htm>

use std::f64::consts::PI;

use crate::{Error, Missing, Range, check};

/// Weather of one civil day. Only the temperature extremes are required.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Day {
    /// Negative in the southern hemisphere.
    pub latitude_deg: f64,
    pub elevation_m: f64,
    /// 1 to 366.
    pub day_of_year: u32,
    pub tmin_c: f64,
    pub tmax_c: f64,
    /// Mean dew point. Preferred over relative humidity.
    pub dew_c: Option<f64>,
    pub rh_max: Option<f64>,
    pub rh_min: Option<f64>,
    /// Mean wind speed over 24 h at `wind_height_m`.
    pub wind_ms: Option<f64>,
    pub wind_height_m: f64,
    /// Incoming solar radiation, MJ per square metre per day.
    pub solar_mj_m2: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Et0 {
    /// Millimetres per day. A single value (`low == high`) when nothing is missing.
    pub mm: Range,
    pub missing: Vec<Missing>,
}

/// Low, central and high stand-ins for a missing input.
///
/// FAO-56 suggests 2 m/s of wind, a dew point at the daily minimum (2 to 3
/// degrees under it in arid places) and a Hargreaves coefficient of 0.16 inland
/// or 0.19 on the coast. Ranges that narrow held the full-data result on fewer
/// than half of the station days in the Limari valley, so these were widened to
/// what was measured there (`examples/station_et0.rs`, fitted on TLH, RPL and
/// INIA66, checked on three others).
const WIND: [f64; 3] = [CALM, 1.5, 2.5];
/// FAO-56 chapter 3: the wind at 2 m "should be limited to about u2 >= 0.5 m/s when used in the
/// ETo equation". Still air still exchanges vapour, carried up by its own warmth.
const CALM: f64 = 0.5;
/// Degrees of dew point under the daily minimum temperature.
const DEW_BELOW_TMIN: [f64; 3] = [-2.5, 1.5, 8.0];
/// Hargreaves radiation coefficient (equation 50).
const KRS: [f64; 3] = [0.11, 0.16, 0.18];

/// Saturation vapour pressure, kPa (equation 11).
pub(crate) fn saturation_kpa(t: f64) -> f64 {
    0.6108 * libm::exp(17.27 * t / (t + 237.3))
}

/// Wind speed at 2 m from a measurement at `height` metres (equation 47).
pub(crate) fn wind_at_2m(speed: f64, height: f64) -> f64 {
    speed * 4.87 / libm::log(67.8 * height - 5.42)
}

/// Extraterrestrial radiation, MJ/m2/day (equations 21 to 25).
fn extraterrestrial(latitude_deg: f64, day_of_year: u32) -> f64 {
    let phi = latitude_deg.to_radians();
    let angle = 2.0 * PI * f64::from(day_of_year) / 365.0;
    let distance = 1.0 + 0.033 * libm::cos(angle);
    let declination = 0.409 * libm::sin(angle - 1.39);
    // Clamped for polar day and night.
    let sunset = libm::acos((-libm::tan(phi) * libm::tan(declination)).clamp(-1.0, 1.0));
    24.0 * 60.0 / PI
        * 0.0820
        * distance
        * (sunset * libm::sin(phi) * libm::sin(declination)
            + libm::cos(phi) * libm::cos(declination) * libm::sin(sunset))
}

/// Actual vapour pressure from measurements, if there are any (equations 14, 17, 18).
pub(crate) fn measured_vapour_kpa(day: &Day) -> Option<f64> {
    let min = saturation_kpa(day.tmin_c);
    let max = saturation_kpa(day.tmax_c);
    match (day.dew_c, day.rh_max, day.rh_min) {
        (Some(dew), _, _) => Some(saturation_kpa(dew)),
        (None, Some(hi), Some(lo)) => Some((min * hi + max * lo) / 200.0),
        (None, Some(hi), None) => Some(min * hi / 100.0),
        _ => None,
    }
}

fn penman_monteith(day: &Day, vapour: f64, wind_2m: f64, solar: f64) -> f64 {
    let mean = (day.tmin_c + day.tmax_c) / 2.0;
    let pressure = 101.3 * libm::pow((293.0 - 0.0065 * day.elevation_m) / 293.0, 5.26);
    let gamma = 0.000_665 * pressure;
    let slope = 4098.0 * saturation_kpa(mean) / (mean + 237.3).powi(2);
    let saturation = (saturation_kpa(day.tmin_c) + saturation_kpa(day.tmax_c)) / 2.0;

    let ra = extraterrestrial(day.latitude_deg, day.day_of_year);
    let clear_sky = (0.75 + 2e-5 * day.elevation_m) * ra;
    let relative = if clear_sky > 0.0 {
        (solar / clear_sky).clamp(0.25, 1.0)
    } else {
        0.25
    };
    let net_short = 0.77 * solar;
    let fourth = ((day.tmax_c + 273.16).powi(4) + (day.tmin_c + 273.16).powi(4)) / 2.0;
    let net_long = 4.903e-9 * fourth * (0.34 - 0.14 * vapour.sqrt()) * (1.35 * relative - 0.35);
    // Soil heat flux is negligible at a daily step (equation 42).
    let net = net_short - net_long;

    let radiative = 0.408 * slope * net;
    let aerodynamic = gamma * 900.0 / (mean + 273.0) * wind_2m * (saturation - vapour).max(0.0);
    ((radiative + aerodynamic) / (slope + gamma * (1.0 + 0.34 * wind_2m))).max(0.0)
}

fn validate(day: &Day) -> Result<(), Error> {
    check("latitude_deg", day.latitude_deg, -90.0, 90.0)?;
    check("elevation_m", day.elevation_m, -430.0, 6000.0)?;
    check("day_of_year", f64::from(day.day_of_year), 1.0, 366.0)?;
    check("tmin_c", day.tmin_c, -60.0, 50.0)?;
    check("tmax_c", day.tmax_c, day.tmin_c, 60.0)?;
    if let Some(v) = day.dew_c {
        check("dew_c", v, -60.0, 40.0)?;
    }
    if let Some(v) = day.rh_max {
        check("rh_max", v, 0.0, 100.0)?;
    }
    if let Some(v) = day.rh_min {
        check("rh_min", v, 0.0, day.rh_max.unwrap_or(100.0))?;
    }
    if let Some(v) = day.wind_ms {
        check("wind_ms", v, 0.0, 60.0)?;
        check("wind_height_m", day.wind_height_m, 0.5, 100.0)?;
    }
    if let Some(v) = day.solar_mj_m2 {
        check("solar_mj_m2", v, 0.0, 50.0)?;
    }
    Ok(())
}

/// Reference evapotranspiration of a day.
///
/// With inputs missing, the range is the extremes over every combination of
/// their stand-ins.
pub fn et0(day: &Day) -> Result<Et0, Error> {
    validate(day)?;
    let ra = extraterrestrial(day.latitude_deg, day.day_of_year);
    let mut missing = Vec::new();

    let vapour: [f64; 3] = match measured_vapour_kpa(day) {
        Some(v) => [v; 3],
        None => {
            missing.push(Missing::Humidity);
            DEW_BELOW_TMIN.map(|d| saturation_kpa(day.tmin_c - d))
        }
    };
    let wind: [f64; 3] = match day.wind_ms {
        Some(v) => [wind_at_2m(v, day.wind_height_m).max(CALM); 3],
        None => {
            missing.push(Missing::Wind);
            WIND
        }
    };
    let solar: [f64; 3] = match day.solar_mj_m2 {
        Some(v) => [v; 3],
        None => {
            missing.push(Missing::Solar);
            let spread = (day.tmax_c - day.tmin_c).sqrt();
            KRS.map(|k| (k * spread * ra).min((0.75 + 2e-5 * day.elevation_m) * ra))
        }
    };

    let mid = penman_monteith(day, vapour[1], wind[1], solar[1]);
    let (mut low, mut high) = (mid, mid);
    for v in vapour {
        for w in wind {
            for s in solar {
                let value = penman_monteith(day, v, w, s);
                low = low.min(value);
                high = high.max(value);
            }
        }
    }
    Ok(Et0 {
        mm: Range { low, mid, high },
        missing,
    })
}
