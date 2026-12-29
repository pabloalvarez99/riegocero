//! One night over a terrain: forecast weather in, air temperature per cell and frost odds out.

use crate::conduction::Column;
use crate::drainage::{Boundary, Forcing, Layer};
use crate::surface::{self, Air};
use crate::{Error, Terrain};

/// Day-ahead forecast for one hour at the reference point.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hour {
    pub air_c: f64,
    pub dew_c: f64,
    /// Wind at 10 m, as weather models give it.
    pub wind_ms: f64,
    /// Fraction of the sky covered, 0 to 1.
    pub cloud: f64,
    /// Sunshine reaching the ground, W/m².
    pub solar_w_m2: f64,
}

#[derive(Clone, Debug)]
pub struct Night {
    pub terrain: Terrain,
    /// The hours just before `hours`, oldest first, ideally two days: they tell how much heat
    /// the ground holds at dusk. Empty means the ground is taken to be as warm as the air.
    pub before: Vec<Hour>,
    /// Consecutive hours, the first one at dusk.
    pub hours: Vec<Hour>,
    /// Elevation the forecast refers to, metres.
    pub reference_elevation_m: f64,
}

/// What the physics says about each cell at one instant.
#[derive(Clone, Debug)]
pub struct Snapshot {
    /// Seconds since the first hour.
    pub t_s: f64,
    /// Forecast air temperature at this instant.
    pub forecast_c: f64,
    /// Soil temperature 10 cm down.
    pub soil_10cm_c: f64,
    /// How much colder than the air the ground has become: the strength of radiative cooling.
    pub cooling_k: f64,
    /// Depth of drained cold air per cell, metres.
    pub cold_depth_m: Vec<f32>,
}

/// Drag of the ground on the draining air (dimensionless): rough farmland with trees and walls.
const DRAG: f64 = 0.02;
/// Rate at which wind erodes the cold layer, per second for each m/s of forecast wind.
const WIND_MIXING: f64 = 5.0e-5;
const SURFACE_STEP_S: f64 = 300.0;
/// Wind at 2 m over short grass from wind at 10 m: the logarithmic profile of FAO-56 eq. 47.
const WIND_2M: f64 = 0.748;
/// Soil of intermediate moisture: conductivity W/(m K), volumetric heat capacity J/(m³ K).
const SOIL: (f64, f64) = (1.0, 2.0e6);

fn check(night: &Night, frame_s: f64) -> Result<(), Error> {
    if night.hours.len() < 2 {
        return Err(Error::Invalid("a night needs at least two forecast hours"));
    }
    if !night.reference_elevation_m.is_finite() {
        return Err(Error::Invalid("reference elevation is missing"));
    }
    let ok = night.before.iter().chain(&night.hours).all(|h| {
        (-60.0..=60.0).contains(&h.air_c)
            && (-80.0..=60.0).contains(&h.dew_c)
            && (0.0..=100.0).contains(&h.wind_ms)
            && (0.0..=1.0).contains(&h.cloud)
            && (0.0..=1500.0).contains(&h.solar_w_m2)
    });
    if !ok {
        return Err(Error::Invalid(
            "a forecast value is missing or out of range",
        ));
    }
    if !(frame_s.is_finite() && frame_s >= 60.0) {
        return Err(Error::Invalid("frames must be at least a minute apart"));
    }
    Ok(())
}

fn at(hours: &[Hour], t_s: f64) -> Hour {
    let x = (t_s / 3600.0).clamp(0.0, (hours.len() - 1) as f64);
    let i = (x.floor() as usize).min(hours.len() - 2);
    let w = x - i as f64;
    let (a, b) = (hours[i], hours[i + 1]);
    let mix = |p: f64, q: f64| p + (q - p) * w;
    Hour {
        air_c: mix(a.air_c, b.air_c),
        dew_c: mix(a.dew_c, b.dew_c),
        wind_ms: mix(a.wind_ms, b.wind_ms),
        cloud: mix(a.cloud, b.cloud),
        solar_w_m2: mix(a.solar_w_m2, b.solar_w_m2),
    }
}

fn air(h: Hour) -> Air {
    Air {
        temperature_c: h.air_c,
        dew_point_c: h.dew_c,
        wind_ms: WIND_2M * h.wind_ms,
        cloud: h.cloud,
        solar_w_m2: h.solar_w_m2,
    }
}

/// The soil column and surface temperature at dusk, after living through `before`. The deep soil
/// starts at the mean air temperature of those hours.
fn ground_at_dusk(night: &Night) -> (Column, f64) {
    let first = night.hours[0];
    let mut hours = night.before.clone();
    hours.push(first);
    let mean = hours.iter().map(|h| h.air_c).sum::<f64>() / hours.len() as f64;
    let mut column = Column::new(0.01, 1.4, 1.0, mean, SOIL.0, SOIL.1);
    let mut surface_c = mean;
    if !night.before.is_empty() {
        let steps = (3600.0 / SURFACE_STEP_S) as usize;
        for i in 0..night.before.len() * steps {
            let weather = at(&hours, (i as f64 + 0.5) * SURFACE_STEP_S);
            surface_c =
                surface::step(&mut column, &air(weather), surface_c, SURFACE_STEP_S).surface_c;
        }
    }
    (column, surface_c)
}

/// Run the surface balance and the cold air layer through the night, calling `frame` every
/// `frame_s` seconds, starting at dusk and ending at the last forecast hour.
pub fn physics(night: &Night, frame_s: f64, mut frame: impl FnMut(Snapshot)) -> Result<(), Error> {
    check(night, frame_s)?;
    let (mut column, mut surface_c) = ground_at_dusk(night);
    let mut layer = Layer::new(&night.terrain, Boundary::Open);
    let end = (night.hours.len() - 1) as f64 * 3600.0;
    let mut t = 0.0;
    let mut next_frame = 0.0;
    loop {
        if t >= next_frame - 1e-6 {
            frame(Snapshot {
                t_s: t,
                forecast_c: at(&night.hours, t).air_c,
                soil_10cm_c: column.at_depth(0.1),
                cooling_k: (at(&night.hours, t).air_c - surface_c).max(0.0),
                cold_depth_m: layer.depth_m().iter().map(|&h| h as f32).collect(),
            });
            next_frame += frame_s;
        }
        if t >= end - 1e-6 {
            return Ok(());
        }
        let dt = SURFACE_STEP_S.min(next_frame - t).min(end - t);
        let weather = at(&night.hours, t + 0.5 * dt);
        let balance = surface::step(&mut column, &air(weather), surface_c, dt);
        surface_c = balance.surface_c;
        // Cold air is made where the ground takes heat from the air: that heat, spread over
        // the air to ground difference, is a depth per second. It comes out at some tens of
        // metres per night hour at most, the order used by drainage models.
        let deficit = (weather.air_c - surface_c).max(1.0);
        let forcing = Forcing {
            reduced_gravity: 9.81 * deficit / (273.15 + weather.air_c),
            production: balance.sensible.max(0.0) / (1.2 * 1005.0 * deficit),
            drag: DRAG,
            mixing: WIND_MIXING * weather.wind_ms,
        };
        layer.advance(&forcing, dt);
        t += dt;
    }
}
