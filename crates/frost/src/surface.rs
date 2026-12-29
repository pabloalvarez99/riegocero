//! Energy balance of bare or short-grass ground, mostly at night.
//!
//! Sunshine absorbed, longwave from the sky (Brutsaert 1975, with a quadratic cloud correction), emission from the
//! ground, sensible heat from the air with a bulk coefficient damped by stability, dew or frost
//! deposition, and conduction into the soil.

use crate::conduction::Column;

const SIGMA: f64 = 5.670_374e-8;
const AIR_DENSITY: f64 = 1.2;
const AIR_HEAT: f64 = 1005.0;
const VAPOUR_HEAT: f64 = 2.5e6;
const EMISSIVITY: f64 = 0.96;
/// Neutral bulk transfer coefficient at 2 m over short vegetation: `k² / (ln(z/z0) ln(z/zh))`
/// with `z0` = 1 cm and `zh` = 1 mm.
const TRANSFER: f64 = 0.004;
/// Smallest wind used, m/s: free convection and drainage keep some exchange in a calm.
const MIN_WIND: f64 = 0.5;
/// Share of the sunshine reflected: the FAO-56 reference grass.
const ALBEDO: f64 = 0.23;

/// Weather at screen height (2 m).
#[derive(Clone, Copy, Debug)]
pub struct Air {
    pub temperature_c: f64,
    pub dew_point_c: f64,
    pub wind_ms: f64,
    /// Fraction of the sky covered, 0 to 1.
    pub cloud: f64,
    /// Sunshine reaching the ground, W/m².
    pub solar_w_m2: f64,
}

/// Saturation vapour pressure over water, hPa (FAO-56 eq. 11).
pub fn saturation_hpa(t: f64) -> f64 {
    6.108 * libm::exp(17.27 * t / (t + 237.3))
}

fn specific_humidity(vapour_hpa: f64) -> f64 {
    0.622 * vapour_hpa / 1013.25
}

/// Longwave radiation arriving from the sky, W/m².
pub fn sky_longwave(air: &Air) -> f64 {
    let kelvin = air.temperature_c + 273.15;
    let clear = 1.24 * libm::pow(saturation_hpa(air.dew_point_c) / kelvin, 1.0 / 7.0);
    let cloud = air.cloud.clamp(0.0, 1.0);
    // Clouds close the gap between the clear sky and a black body.
    let emissivity = clear + (1.0 - clear) * 0.84 * cloud * cloud;
    emissivity * SIGMA * kelvin.powi(4)
}

/// Fluxes over one step, W/m², positive toward the ground surface.
#[derive(Clone, Copy, Debug)]
pub struct Balance {
    pub surface_c: f64,
    pub net_shortwave: f64,
    pub net_longwave: f64,
    /// Heat given by the air to the ground: what cools the air.
    pub sensible: f64,
    pub latent: f64,
    /// Heat entering the soil.
    pub ground: f64,
}

fn exchange(air: &Air, surface_c: f64) -> f64 {
    let wind = air.wind_ms.max(MIN_WIND);
    // Bulk Richardson number of the 2 m layer: positive when the ground is the colder one.
    let richardson = (9.81 * 2.0 * (air.temperature_c - surface_c)
        / (273.15 + air.temperature_c)
        / wind.powi(2))
    .clamp(-10.0, 2.0);
    TRANSFER * stability(richardson) * wind
}

/// The Louis (1979) correction of the neutral exchange: damped over cold ground, stirred up by
/// convection over warm ground.
fn stability(richardson: f64) -> f64 {
    if richardson >= 0.0 {
        // Turbulence never fully shuts down at night over rough farmland.
        return (1.0 / (1.0 + 4.7 * richardson).powi(2)).max(0.1);
    }
    // Unstable branch for heat with b = c = 5, z = 2 m and z0 = 1 cm: `3 b c C_N sqrt(z / z0)`
    // with the neutral momentum coefficient `C_N = (0.4 / ln(z / z0))^2`.
    let neutral = (0.4 / libm::log(200.0)).powi(2);
    let convection = 75.0 * neutral * 200.0f64.sqrt();
    1.0 - 15.0 * richardson / (1.0 + convection * (-richardson).sqrt())
}

fn fluxes(air: &Air, sky: f64, surface_c: f64, coefficient: f64) -> (f64, f64, f64) {
    let net = EMISSIVITY * (sky - SIGMA * (surface_c + 273.15).powi(4));
    let sensible = AIR_DENSITY * AIR_HEAT * coefficient * (air.temperature_c - surface_c);
    let excess = specific_humidity(saturation_hpa(air.dew_point_c))
        - specific_humidity(saturation_hpa(surface_c));
    // Only deposition: night-time evaporation from farmland is small and depends on soil water.
    let latent = AIR_DENSITY * VAPOUR_HEAT * coefficient * excess.max(0.0);
    (net, sensible, latent)
}

/// Advance the soil `dt` seconds under `air`, finding the surface temperature that closes the
/// balance at the end of the step. `guess_c` is the previous surface temperature.
pub fn step(column: &mut Column, air: &Air, guess_c: f64, dt: f64) -> Balance {
    let sky = sky_longwave(air);
    // The exchange coefficient is lagged one step, which keeps the equation monotone.
    let coefficient = exchange(air, guess_c);
    let (a, b) = column.response(dt);
    let half = column.top_half_m() / column.conductivity();
    let sun = (1.0 - ALBEDO) * air.solar_w_m2.max(0.0);
    // Surface temperature satisfies Ts = a + (b + half) * (S + Rn + H + LE); the right side falls
    // as Ts rises, so bisection cannot fail.
    let gap = |ts: f64| {
        let (net, sensible, latent) = fluxes(air, sky, ts, coefficient);
        ts - a - (b + half) * (sun + net + sensible + latent)
    };
    let (mut low, mut high) = (-60.0, 90.0);
    for _ in 0..50 {
        let mid = 0.5 * (low + high);
        if gap(mid) > 0.0 {
            high = mid;
        } else {
            low = mid;
        }
    }
    let surface_c = 0.5 * (low + high);
    let (net_longwave, sensible, latent) = fluxes(air, sky, surface_c, coefficient);
    let ground = sun + net_longwave + sensible + latent;
    column.step(ground, dt);
    Balance {
        surface_c,
        net_shortwave: sun,
        net_longwave,
        sensible,
        latent,
        ground,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn clear_calm() -> Air {
        Air {
            temperature_c: 5.0,
            dew_point_c: -3.0,
            wind_ms: 1.0,
            cloud: 0.0,
            solar_w_m2: 0.0,
        }
    }

    fn after_hours(air: Air, hours: usize) -> Balance {
        let mut column = Column::new(0.01, 1.4, 1.0, air.temperature_c, 1.0, 2.0e6);
        let mut surface = air.temperature_c;
        let mut out = None;
        for _ in 0..hours * 6 {
            let balance = step(&mut column, &air, surface, 600.0);
            surface = balance.surface_c;
            out = Some(balance);
        }
        out.unwrap()
    }

    #[test]
    fn a_clear_calm_night_cools_the_ground_below_the_air() {
        let b = after_hours(clear_calm(), 10);
        assert!(b.surface_c < 3.0 && b.surface_c > -12.0, "{b:?}");
        assert!(b.net_longwave < -30.0 && b.net_longwave > -110.0, "{b:?}");
        assert!(b.sensible > 0.0 && b.ground < 0.0, "{b:?}");
    }

    #[test]
    fn cloud_wind_and_humidity_each_keep_the_ground_warmer() {
        let base = after_hours(clear_calm(), 10).surface_c;
        let cloudy = Air {
            cloud: 1.0,
            ..clear_calm()
        };
        let windy = Air {
            wind_ms: 6.0,
            ..clear_calm()
        };
        let humid = Air {
            dew_point_c: 4.0,
            ..clear_calm()
        };
        for air in [cloudy, windy, humid] {
            let warmer = after_hours(air, 10).surface_c;
            assert!(warmer > base + 0.5, "{air:?}: {warmer} vs {base}");
        }
    }

    /// The surface temperature of ground that stores and conducts nothing: all fluxes cancel.
    fn insulated(air: &Air) -> Balance {
        let mut column = Column::new(0.01, 1.0, 0.01, air.temperature_c, 1.0e-9, 1.0);
        let mut balance = step(&mut column, air, air.temperature_c, 1.0e9);
        for _ in 0..20 {
            balance = step(&mut column, air, balance.surface_c, 1.0e9);
        }
        balance
    }

    /// Linear solution for a small difference: `Ts - Ta = R / (rho c_p C_H u + 4 e sigma T^3)`,
    /// with `R` the radiation absorbed by ground at air temperature.
    fn linear(air: &Air) -> f64 {
        let kelvin = air.temperature_c + 273.15;
        let radiation = (1.0 - ALBEDO) * air.solar_w_m2
            + EMISSIVITY * (sky_longwave(air) - SIGMA * kelvin.powi(4));
        let turbulent = AIR_DENSITY * AIR_HEAT * TRANSFER * air.wind_ms;
        radiation / (turbulent + 4.0 * EMISSIVITY * SIGMA * kelvin.powi(3))
    }

    #[test]
    fn wind_brings_the_ground_to_the_air_as_the_linear_solution_says() {
        for wind_ms in [10.0, 20.0, 40.0] {
            // Air too dry for dew, so only radiation and wind act.
            let air = Air {
                wind_ms,
                dew_point_c: -40.0,
                ..clear_calm()
            };
            let got = insulated(&air).surface_c - air.temperature_c;
            let want = linear(&air);
            assert!(
                (got - want).abs() < 0.03 * want.abs(),
                "{wind_ms}: {got} {want}"
            );
        }
    }

    #[test]
    fn sunshine_warms_the_ground_as_the_linear_solution_says() {
        let air = Air {
            wind_ms: 20.0,
            dew_point_c: -40.0,
            solar_w_m2: 300.0,
            ..clear_calm()
        };
        let got = insulated(&air).surface_c - air.temperature_c;
        let want = linear(&air);
        assert!(
            want > 0.0 && (got - want).abs() < 0.03 * want,
            "{got} {want}"
        );
    }

    #[test]
    fn sky_emission_matches_brutsaert_and_clouds_close_most_of_the_gap() {
        // 15 C air with 10 hPa of vapour: 1.24 (10 / 288.15)^(1/7) = 0.767 by hand.
        let dew = {
            let x = (10.0f64 / 6.108).ln();
            237.3 * x / (17.27 - x)
        };
        let emissivity = |cloud| {
            let air = Air {
                temperature_c: 15.0,
                dew_point_c: dew,
                cloud,
                ..clear_calm()
            };
            sky_longwave(&air) / (SIGMA * 288.15f64.powi(4))
        };
        assert!(
            (emissivity(0.0) - 0.767).abs() < 0.001,
            "{}",
            emissivity(0.0)
        );
        let overcast = 0.767 + (1.0 - 0.767) * 0.84;
        assert!((emissivity(1.0) - overcast).abs() < 0.001);
        assert!((emissivity(0.5) - (0.767 + (1.0 - 0.767) * 0.21)).abs() < 0.001);
    }

    #[test]
    fn convection_matches_louis_and_joins_the_stable_side() {
        // By hand: C_N = (0.4 / 5.298)^2 = 0.0057, 75 C_N sqrt(200) = 6.046.
        assert!((stability(-1.0) - (1.0 + 15.0 / 7.046)).abs() < 0.002);
        assert!((stability(-1.0e-12) - stability(0.0)).abs() < 1.0e-9);
        assert!(stability(-0.25) > 1.5 && stability(0.25) < 0.3);
    }

    /// Worked by hand, ending at a surface of exactly 0 °C under 5 °C air, dew point -3, 1 m/s:
    /// sky 236.33 W/m² (clear-sky emissivity 0.69629), net longwave 0.96 (236.33 - 315.66) =
    /// -76.155; Richardson number 0.35269, damping 1 / (1 + 4.7 Ri)² = 0.14158, so the air gives
    /// 1.2 * 1005 * 0.004 * 0.14158 * 5 = 3.415; no dew at this humidity. One 0.1 m soil layer
    /// with 2e6 J/(m³ K) and 1 W/(m K) loses 72.740 W/m² for 600 s: it must start at 3.855199 °C
    /// and end at 3.636980 °C.
    #[test]
    fn one_step_closes_the_balance_worked_by_hand() {
        let air = clear_calm();
        let mut column = Column::new(0.1, 1.0, 0.1, 3.855_199, 1.0, 2.0e6);
        let b = step(&mut column, &air, 0.0, 600.0);
        assert!(b.surface_c.abs() < 1e-4, "{b:?}");
        assert!((b.net_longwave + 76.155).abs() < 1e-3, "{b:?}");
        assert!((b.sensible - 3.415).abs() < 1e-3, "{b:?}");
        assert!(b.latent == 0.0 && b.net_shortwave == 0.0, "{b:?}");
        assert!((b.ground + 72.740).abs() < 1e-3, "{b:?}");
        assert!((column.top() - 3.636_980).abs() < 1e-4, "{}", column.top());
    }
}
