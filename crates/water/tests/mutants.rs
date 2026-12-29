//! What mutation testing found unchecked. Expected values come from FAO-56
//! (printed examples, equations and tables) or, where the rule is ours and not
//! FAO's, from the rule as documented, worked by hand. None is read back from
//! the function under test.

use riegocero_water::{Crop, Day, Error, Flow, Missing, Request, Soil, Stage, System, et0, plan};

/// Saturation vapour pressure, kPa (FAO-56 equation 11).
fn e0(t: f64) -> f64 {
    0.6108 * (17.27 * t / (t + 237.3)).exp()
}

/// Dew point of a vapour pressure (equation 11 solved for temperature).
fn dew_of(ea: f64) -> f64 {
    let x = (ea / 0.6108).ln();
    237.3 * x / (17.27 - x)
}

/// A summer day in the Limari valley with everything measured.
fn day() -> Day {
    Day {
        latitude_deg: -30.6052,
        elevation_m: 281.0,
        day_of_year: 363,
        tmin_c: 14.4,
        tmax_c: 29.1,
        dew_c: Some(14.6),
        rh_max: None,
        rh_min: None,
        wind_ms: Some(2.0),
        wind_height_m: 2.0,
        solar_mj_m2: Some(30.0),
    }
}

fn request() -> Request {
    Request {
        day: day(),
        crop: Crop::from_id("table_grape").unwrap(),
        stage: Stage::Mid,
        system: Some(System::Drip),
        flow: None,
        soil: Some(Soil::Loam),
        days_since_irrigation: 1,
        rain_mm: 0.0,
        rain_forecast_mm: None,
        rain_chance_pct: None,
        owed_mm: None,
        recent_etc_mm: None,
    }
}

/// A crop with FAO-56 table values only: no Chilean range, corrected for climate.
fn fao_crop(kc: [f64; 3], height_m: f64, root_m: f64, depletion: f64) -> &'static Crop {
    let mut crop = *Crop::from_id("lettuce").unwrap();
    (crop.kc, crop.height_m, crop.root_m, crop.depletion) = (kc, height_m, root_m, depletion);
    Box::leak(Box::new(crop))
}

#[track_caller]
fn near(got: f64, want: f64, tolerance: f64) {
    assert!((got - want).abs() <= tolerance, "got {got}, want {want}");
}

// --- ET0 ---------------------------------------------------------------

/// With no humidity, FAO-56 takes the dew point at the daily minimum, and 2 to
/// 3 degrees under it in arid places (chapter 3, equation 48 and annex 6). The
/// central figure must stay within that advice, and the range must reach past
/// it on both sides.
#[test]
fn without_humidity_the_central_figure_follows_fao_advice() {
    let base = Day {
        dew_c: None,
        ..day()
    };
    let at = |dew: f64| {
        et0(&Day {
            dew_c: Some(dew),
            ..base
        })
        .unwrap()
        .mm
        .mid
    };
    let result = et0(&base).unwrap();
    assert_eq!(result.missing, [Missing::Humidity]);
    let (humid, arid) = (at(base.tmin_c), at(base.tmin_c - 3.0));
    assert!(
        humid <= result.mm.mid && result.mm.mid <= arid,
        "{result:?}"
    );
    assert!(result.mm.low < humid && arid < result.mm.high, "{result:?}");
}

/// Equation 18 with the figures of example 5: Tmin 18, RHmax 82 %, so
/// ea = 2.064 x 0.82.
#[test]
fn maximum_humidity_alone_follows_equation_18() {
    let base = Day {
        tmin_c: 18.0,
        tmax_c: 25.0,
        dew_c: None,
        ..day()
    };
    let by_rh = et0(&Day {
        rh_max: Some(82.0),
        ..base
    })
    .unwrap();
    let by_dew = et0(&Day {
        dew_c: Some(dew_of(2.064 * 0.82)),
        ..base
    })
    .unwrap();
    assert!(by_rh.missing.is_empty());
    near(by_rh.mm.mid, by_dew.mm.mid, 0.002);
}

/// Radiation estimated from temperatures is limited to the clear-sky value
/// (note under equation 50; equation 37). Example 8 prints Ra = 32.2 for
/// 20 degrees south on 3 September.
#[test]
fn estimated_radiation_stops_at_the_clear_sky_value() {
    let base = Day {
        latitude_deg: -20.0,
        elevation_m: 2000.0,
        day_of_year: 246,
        tmin_c: 2.0,
        tmax_c: 32.0,
        dew_c: Some(2.0),
        solar_mj_m2: None,
        ..day()
    };
    let clear_sky = (0.75 + 2e-5 * 2000.0) * 32.2;
    let limited = et0(&Day {
        solar_mj_m2: Some(clear_sky),
        ..base
    })
    .unwrap();
    let estimated = et0(&base).unwrap().mm;
    near(estimated.mid, limited.mm.mid, 0.015);
    near(estimated.high, limited.mm.mid, 0.015);
}

/// Polar night: no extraterrestrial radiation, but dry wind still takes water.
/// The relative radiation must not become 0/0.
#[test]
fn a_dry_wind_in_the_polar_night_still_evaporates() {
    let night = Day {
        latitude_deg: 80.0,
        elevation_m: 0.0,
        day_of_year: 355,
        tmin_c: -5.0,
        tmax_c: 0.0,
        dew_c: Some(-20.0),
        wind_ms: Some(5.0),
        solar_mj_m2: Some(0.0),
        ..day()
    };
    let mm = et0(&night).unwrap().mm.mid;
    assert!(mm > 0.0, "{mm}");
}

// --- Crop coefficient --------------------------------------------------

/// Example 27, maize (Kc mid 1.20, 2 m): 1.07 near Taipei and 1.30 near Mocha.
/// The minimum humidity is given as a dew point (equation 63), which is how the
/// page's weather forecast gives it.
#[test]
fn kc_mid_from_a_dew_point_gives_example_27() {
    let mut r = request();
    r.crop = fao_crop([0.3, 1.20, 0.35], 2.0, 1.0, 0.55);
    for (wind, rh_min, printed) in [(1.3, 75.0, 1.07), (4.6, 44.0, 1.30)] {
        r.day.wind_ms = Some(wind);
        r.day.dew_c = Some(dew_of(e0(r.day.tmax_c) * rh_min / 100.0));
        near(plan(&r).unwrap().kc.mid, printed, 0.005);
    }
}

/// Box 15, dry bean: wind 2.2 m/s and RHmin 30 % raise Kc mid from 1.15 to
/// 1.19; Kc end 0.35 is under 0.45 and is not adjusted (equation 65). Halfway
/// along a stage the coefficient is the mean of its ends (chapter 6, Kc curve).
#[test]
fn development_and_late_stages_follow_the_fao_curve() {
    let mut r = request();
    r.crop = fao_crop([0.4, 1.15, 0.35], 0.4, 0.6, 0.45);
    r.day.wind_ms = Some(2.2);
    r.day.rh_min = Some(30.0);
    r.stage = Stage::Late;
    let late = plan(&r).unwrap().kc;
    near(late.mid, (1.19 + 0.35) / 2.0, 0.003);
    near(late.low, 0.35, 1e-12);
    r.stage = Stage::Development;
    near(plan(&r).unwrap().kc.mid, (0.40 + 1.19) / 2.0, 0.003);
}

/// ETc = Kc x ET0 (equation 58), at the low end as well.
#[test]
fn every_end_of_the_crop_demand_is_kc_times_et0() {
    let mut r = request();
    r.stage = Stage::Development;
    r.day.dew_c = None;
    r.day.wind_ms = None;
    let p = plan(&r).unwrap();
    near(p.etc_mm.low, p.kc.low * p.et0_mm.low, 1e-12);
    near(p.etc_mm.high, p.kc.high * p.et0_mm.high, 1e-12);
}

// --- Soil --------------------------------------------------------------

/// Example 36 inputs for tomato on loamy sand (Zr 0.8 m, p 0.40, 0.06 to 0.12
/// of water; middle 90 mm per metre), with p corrected for demand (table 22,
/// note 2).
#[test]
fn readily_available_water_follows_equations_82_and_83() {
    let mut r = request();
    r.crop = fao_crop([0.6, 1.15, 0.8], 0.6, 0.8, 0.40);
    r.soil = Some(Soil::LoamySand);
    let p = plan(&r).unwrap();
    let depth = 1000.0 * 0.8 * (0.40 + 0.04 * (5.0 - p.etc_mm.mid));
    near(p.raw_mm.low, 0.06 * depth, 1e-9);
    near(p.raw_mm.mid, 0.09 * depth, 1e-9);
    near(p.raw_mm.high, 0.12 * depth, 1e-9);
    // Table 20: trickle irrigation wets 0.3 to 0.4 of the ground.
    near(p.store_mm.low, 0.3 * p.raw_mm.low, 1e-9);
    near(p.store_mm.mid, 0.35 * p.raw_mm.mid, 1e-9);
    near(p.store_mm.high, 0.4 * p.raw_mm.high, 1e-9);
}

/// The root zone cannot lose more than TAW (equations 82 and 86): avocado,
/// 0.5 m of roots, on sand holding at most 0.11.
#[test]
fn a_shallow_root_zone_caps_the_shortfall() {
    let mut r = request();
    r.crop = Crop::from_id("avocado").unwrap();
    r.soil = Some(Soil::Sand);
    r.days_since_irrigation = 60;
    let p = plan(&r).unwrap();
    assert!(p.capped);
    near(p.net_mm.mid, 1000.0 * 0.11 * 0.5, 1e-9);
}

/// Rain up to 0.2 ET0 evaporates (chapter 8); what is over that counts.
#[test]
fn only_rain_over_a_fifth_of_et0_counts() {
    let mut r = request();
    r.days_since_irrigation = 3;
    let dry = plan(&r).unwrap();
    r.rain_mm = 0.1 * dry.et0_mm.mid;
    near(plan(&r).unwrap().net_mm.mid, dry.net_mm.mid, 1e-9);
    r.rain_mm = 0.5 * dry.et0_mm.mid;
    near(
        plan(&r).unwrap().net_mm.mid,
        dry.net_mm.mid - (r.rain_mm - 0.2 * dry.et0_mm.mid),
        1e-9,
    );
}

// --- Our own rules, worked by hand -------------------------------------

/// Half the forecast rain counts, less the 0.2 ET0 that evaporates; it is
/// waited for only when that covers a day's use.
#[test]
fn rain_is_waited_for_from_the_amount_that_covers_a_day() {
    let mut r = request();
    r.system = Some(System::Sprinkler);
    let dry = plan(&r).unwrap();
    let enough = (dry.etc_mm.mid + 0.2 * dry.et0_mm.mid) / 0.5;
    r.rain_chance_pct = Some(100.0);
    r.rain_forecast_mm = Some(enough * 1.001);
    assert!(plan(&r).unwrap().wait);
    r.rain_forecast_mm = Some(enough * 0.999);
    assert!(!plan(&r).unwrap().wait);
}

/// Waiting is safe only if two days at 1.5 times the use, plus what is owed,
/// less the rain already fallen (what of it did not evaporate), fit in the smallest
/// store. Grape on loam under sprinklers at 5 mm a day: p = 0.35 + 0.04 (5 - 7.5)
/// = 0.25 and the store is 0.13 x 1000 x 0.25 = 32.5 mm. 15 + owed - rain fits while
/// owed is at most 17.5 + rain, where rain is 3 - 0.2 ET0.
#[test]
fn rain_is_not_waited_for_once_two_days_no_longer_fit() {
    let mut r = request();
    r.system = Some(System::Sprinkler);
    r.recent_etc_mm = Some(5.0);
    r.rain_mm = 3.0;
    (r.rain_forecast_mm, r.rain_chance_pct) = (Some(100.0), Some(100.0));
    let limit = 17.5 + 3.0 - 0.2 * plan(&r).unwrap().et0_mm.mid;
    r.owed_mm = Some(limit - 0.05);
    assert!(plan(&r).unwrap().wait);
    r.owed_mm = Some(limit + 0.05);
    assert!(!plan(&r).unwrap().wait);
}

/// The record's use stands unless the forecast exceeds it by more than the
/// forecast's own error, 30 %.
#[test]
fn a_forecast_counts_only_beyond_its_own_error() {
    let mut r = request();
    r.owed_mm = Some(0.0);
    r.recent_etc_mm = Some(1.0);
    let p = plan(&r).unwrap();
    near(p.net_mm.mid, p.etc_mm.mid / 1.3, 1e-9);
}

/// With a record the store is sized with the real use (5 mm: p = 0.35, so 45.5,
/// 54.25 and 63 mm of readily available water) and micro-sprinklers wet 0.3 to 1.0.
#[test]
fn with_a_record_the_pulses_are_sized_with_the_real_use() {
    let mut r = request();
    r.system = Some(System::Micro);
    r.owed_mm = Some(0.0);
    r.recent_etc_mm = Some(5.0);
    let p = plan(&r).unwrap();
    near(p.store_mm.low, 45.5 * 0.3, 1e-9);
    near(p.store_mm.mid, 54.25 * 0.65, 1e-9);
    near(p.store_mm.high, 63.0, 1e-9);
}

/// What is owed comes back at most one large store a day on top of the use.
#[test]
fn a_large_debt_is_repaid_a_store_at_a_time() {
    let mut r = request();
    r.owed_mm = Some(60.0);
    r.recent_etc_mm = Some(5.0);
    let p = plan(&r).unwrap();
    near(p.net_mm.mid, 65.0, 1e-9);
    near(p.today_mm.mid, 5.0 + 63.0 * 0.4, 1e-9);
}

/// "Falls short" is a statement about the record's real use, and a system that
/// gives exactly that much keeps up.
#[test]
fn a_system_falls_short_only_when_the_recorded_use_is_more_than_it_gives() {
    let mut r = request();
    r.flow = Some(Flow::MmPerHour(0.3));
    r.owed_mm = Some(2.0);
    r.recent_etc_mm = Some(0.3 * 24.0 * 0.90);
    assert!(!plan(&r).unwrap().falls_short);
    // No record: a slow system and a small shortfall say nothing about it.
    let mut r = request();
    r.system = Some(System::Sprinkler);
    r.flow = Some(Flow::MmPerHour(0.1));
    r.rain_mm = plan(&r).unwrap().etc_mm.mid - 1.0;
    assert!(!plan(&r).unwrap().falls_short);
}

/// A system that keeps up is never told to run past 24 hours, and the water
/// shown is the water those hours apply.
#[test]
fn the_high_end_stops_at_a_full_day_and_the_water_matches() {
    let mut r = request();
    r.soil = Some(Soil::Sand);
    r.days_since_irrigation = 10;
    (r.day.dew_c, r.day.wind_ms, r.day.solar_mj_m2) = (None, None, None);
    let gross = plan(&r).unwrap().gross_mm.unwrap();
    assert!(gross.high > gross.mid * 1.03, "{gross:?}");
    // A flow that needs 23.5 hours for the central figure.
    let rate = gross.mid / 23.5;
    r.flow = Some(Flow::MmPerHour(rate));
    let p = plan(&r).unwrap();
    assert!(p.fits);
    near(p.minutes.unwrap().high, 24.0 * 60.0, 1e-9);
    near(p.gross_mm.unwrap().high, rate * 24.0, 1e-9);
}

#[test]
fn nothing_to_apply_is_zero_and_not_undefined() {
    let mut r = request();
    r.flow = Some(Flow::MmPerHour(2.0));
    r.rain_mm = 200.0;
    let p = plan(&r).unwrap();
    assert_eq!(p.gross_mm.unwrap().high, 0.0);
    assert_eq!(p.minutes.unwrap().high, 0.0);
}

/// Saturated, windless and dark at 40 degrees: ET0 is zero, and "days it lasts"
/// is documented as 0 then, not infinity.
#[test]
fn no_use_means_no_days_to_count() {
    let mut r = request();
    r.day = Day {
        tmin_c: 40.0,
        tmax_c: 40.0,
        dew_c: Some(40.0),
        wind_ms: Some(0.0),
        solar_mj_m2: Some(0.0),
        ..day()
    };
    let p = plan(&r).unwrap();
    assert_eq!(p.et0_mm.mid, 0.0);
    assert_eq!(p.holds_days, 0.0);
}

/// The page picks its texts by these codes (web/src/engine.ts).
#[test]
fn codes_and_messages_name_what_they_are_about() {
    let all = [
        Missing::Humidity,
        Missing::Wind,
        Missing::Solar,
        Missing::System,
        Missing::Flow,
        Missing::Soil,
    ];
    assert_eq!(
        all.map(Missing::code),
        ["humidity", "wind", "solar", "system", "flow", "soil"]
    );
    assert_eq!(
        Error::Invalid("tmin_c").to_string(),
        "invalid value for tmin_c"
    );
}

/// Equation 86 keeps the depletion at or under TAW: a shortfall of exactly TAW
/// (sand, 0.11 of a metre of roots, 110 mm) has not been cut.
#[test]
fn a_shortfall_of_exactly_taw_is_not_called_capped() {
    let mut r = request();
    r.soil = Some(Soil::Sand);
    r.recent_etc_mm = Some(10.0);
    r.owed_mm = Some(100.0);
    let p = plan(&r).unwrap();
    assert!(!p.capped);
    near(p.net_mm.mid, 110.0, 1e-9);
    r.owed_mm = Some(100.5);
    assert!(plan(&r).unwrap().capped);
}

/// What goes in today never falls when the day is hotter, the crop used more or more days
/// went by, never rises with rain, and moves no faster than what moved it. Found on the
/// way: at 23.25 °C the card asked for 24 mm and at 23.5 °C for 3.5 mm of the same 24.
#[test]
fn todays_water_has_no_steps() {
    let asked = |p: &riegocero_water::Plan| if p.wait { 0.0 } else { p.today_mm.mid };
    let crops = ["citrus", "table_grape", "lettuce", "walnut", "potato"];
    let soils = [None, Some(Soil::Sand), Some(Soil::Loam), Some(Soil::Clay)];
    for id in crops {
        for soil in soils {
            for owed in [None, Some(0.0), Some(12.0), Some(40.0)] {
                for litres_per_hour in [1.0, 8.0] {
                    let mut base = request();
                    base.crop = Crop::from_id(id).unwrap();
                    base.soil = soil;
                    base.system = Some(System::Drip);
                    base.flow = Some(Flow::Emitters {
                        litres_per_hour,
                        emitter_spacing_m: 1.0,
                        line_spacing_m: 3.0,
                    });
                    base.owed_mm = owed;
                    base.recent_etc_mm = owed.map(|_| 3.0);
                    base.days_since_irrigation = 7;
                    let walk = |steps: u32,
                                step: &dyn Fn(&mut Request, f64),
                                sign: f64,
                                most: f64| {
                        let mut before: Option<f64> = None;
                        for i in 0..steps {
                            let mut r = base.clone();
                            step(&mut r, f64::from(i));
                            let now = asked(&plan(&r).unwrap());
                            if let Some(was) = before {
                                let change = (now - was) * sign;
                                assert!(
                                    change >= -1e-9 && change <= most,
                                    "{id} {soil:?} owed {owed:?} at {litres_per_hour}: step {i}, {was} to {now}"
                                );
                            }
                            before = Some(now);
                        }
                    };
                    // A quarter of a degree moves a day's use by little over a tenth of a
                    // millimetre, over seven days about one.
                    walk(100, &|r, i| r.day.tmax_c = 18.0 + 0.25 * i, 1.0, 2.0);
                    walk(200, &|r, i| r.rain_mm = 0.25 * i, -1.0, 0.25 + 1e-9);
                    if let Some(mm) = owed {
                        walk(
                            200,
                            &|r, i| r.owed_mm = Some(mm + 0.25 * i),
                            1.0,
                            0.25 + 1e-9,
                        );
                        walk(100, &|r, i| r.recent_etc_mm = Some(0.1 * i), 1.0, 0.2);
                    } else {
                        // One day more is one day's use more, at most.
                        walk(30, &|r, i| r.days_since_irrigation = i as u32, 1.0, 12.0);
                    }
                }
            }
        }
    }
}

/// Without knowing the soil, the warning of thirst is that of the poorest one.
#[test]
fn an_unknown_soil_is_warned_of_thirst_like_the_poorest() {
    let mut r = request();
    let holds = |r: &Request| plan(r).unwrap().holds_days;
    r.system = Some(System::Drip);
    r.soil = None;
    let unknown = holds(&r);
    for soil in [
        Soil::Sand,
        Soil::LoamySand,
        Soil::SandyLoam,
        Soil::Loam,
        Soil::SiltLoam,
        Soil::ClayLoam,
        Soil::Clay,
    ] {
        r.soil = Some(soil);
        assert!(unknown <= holds(&r), "{soil:?}: {unknown} {}", holds(&r));
    }
}
