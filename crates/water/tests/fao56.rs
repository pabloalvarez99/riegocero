//! Worked examples published in FAO-56. Expected values are the printed ones.

use riegocero_water::{Crop, Day, Flow, Missing, Request, Soil, Stage, System, et0, plan};

/// Example 18: Uccle, 6 July, daily data.
fn uccle() -> Day {
    Day {
        latitude_deg: 50.8,
        elevation_m: 100.0,
        day_of_year: 187,
        tmin_c: 12.3,
        tmax_c: 21.5,
        dew_c: None,
        rh_max: Some(84.0),
        rh_min: Some(63.0),
        wind_ms: Some(10.0 / 3.6),
        wind_height_m: 10.0,
        // Printed Rs, from 9.25 sunshine hours.
        solar_mj_m2: Some(22.07),
    }
}

#[test]
fn example_18_daily_data() {
    let result = et0(&uccle()).unwrap();
    assert!((result.mm.mid - 3.88).abs() < 0.02, "{}", result.mm.mid);
    assert_eq!(result.mm.low, result.mm.high);
    assert!(result.missing.is_empty());
}

#[test]
fn example_17_bangkok() {
    // Monthly data with soil heat flux 0.14, which the daily step ignores:
    // the printed 5.72 then becomes 5.72 + 0.408 * 0.14 * 0.685 = 5.76.
    let day = Day {
        latitude_deg: 13.73,
        elevation_m: 2.0,
        day_of_year: 105,
        tmin_c: 25.6,
        tmax_c: 34.8,
        dew_c: None,
        rh_max: None,
        rh_min: None,
        wind_ms: Some(2.0),
        wind_height_m: 2.0,
        solar_mj_m2: Some(22.65),
    };
    // The example gives vapour pressure 2.85 kPa; its dew point is 23.15 C.
    let day = Day {
        dew_c: Some(237.3 * (2.85f64 / 0.6108).ln() / (17.27 - (2.85f64 / 0.6108).ln())),
        ..day
    };
    let value = et0(&day).unwrap().mm.mid;
    assert!((value - 5.76).abs() < 0.02, "{value}");
}

#[test]
fn example_20_temperature_only() {
    let day = Day {
        latitude_deg: 45.72,
        elevation_m: 200.0,
        day_of_year: 196,
        tmin_c: 14.8,
        tmax_c: 26.6,
        dew_c: None,
        rh_max: None,
        rh_min: None,
        wind_ms: None,
        wind_height_m: 2.0,
        solar_mj_m2: None,
    };
    let result = et0(&day).unwrap();
    assert_eq!(
        result.missing,
        [Missing::Humidity, Missing::Wind, Missing::Solar]
    );
    // The example assumes dew point at the minimum, which is the low-demand
    // end here; 4.56 is its printed 3.17 + 1.39.
    let at_tmin = et0(&Day {
        dew_c: Some(14.8),
        wind_ms: Some(2.0),
        ..day
    })
    .unwrap();
    assert!((at_tmin.mm.mid - 4.56).abs() < 0.02, "{}", at_tmin.mm.mid);
    assert!(result.mm.low < 4.56 && 4.56 < result.mm.high);
}

fn request() -> Request {
    Request {
        day: uccle(),
        crop: Crop::from_id("table_grape").unwrap(),
        stage: Stage::Mid,
        system: Some(System::Drip),
        flow: Some(Flow::Emitters {
            litres_per_hour: 4.0,
            emitter_spacing_m: 1.0,
            line_spacing_m: 2.0,
        }),
        soil: Some(Soil::Loam),
        days_since_irrigation: 2,
        rain_mm: 0.0,
    }
}

#[test]
fn water_is_conserved_from_demand_to_minutes() {
    let p = plan(&request()).unwrap();
    assert!((p.net_mm.mid - 2.0 * p.etc_mm.mid).abs() < 1e-12);
    let gross = p.gross_mm.unwrap();
    assert!((gross.mid * 0.90 - p.net_mm.mid).abs() < 1e-12);
    // 4 L/h over 2 square metres is 2 mm/h.
    assert!((p.minutes.unwrap().mid - gross.mid * 30.0).abs() < 1e-9);
    assert!(p.minutes.unwrap().low < p.minutes.unwrap().mid);
    assert!(p.minutes.unwrap().mid < p.minutes.unwrap().high);
    assert!(p.missing.is_empty());
}

#[test]
fn climate_adjustment_follows_box_14() {
    // Box 14: wheat, sub-humid (RHmin 45), 4 m/s gives +0.05 for a 1 m crop.
    // Table grapes are 2 m tall: 0.08 * (2/3)^0.3 = 0.071.
    let mut r = request();
    r.day.rh_min = Some(45.0);
    r.day.wind_ms = Some(4.0);
    r.day.wind_height_m = 2.0;
    let kc = plan(&r).unwrap().kc;
    assert!((kc.mid - 0.921).abs() < 0.002, "{}", kc.mid);
    assert!((kc.low - 0.85).abs() < 1e-12);
}

#[test]
fn what_is_unknown_is_asked_for_not_invented() {
    let mut r = request();
    r.system = None;
    r.flow = None;
    r.soil = None;
    let p = plan(&r).unwrap();
    assert!(p.gross_mm.is_none() && p.minutes.is_none());
    assert_eq!(p.missing, [Missing::System, Missing::Flow, Missing::Soil]);
    assert!(p.raw_mm.low < p.raw_mm.high);
}

#[test]
fn light_rain_is_ignored_and_heavy_rain_cancels() {
    let mut r = request();
    r.rain_mm = 0.5;
    let dry = plan(&request()).unwrap().net_mm;
    assert_eq!(plan(&r).unwrap().net_mm, dry);
    r.rain_mm = 60.0;
    assert_eq!(plan(&r).unwrap().minutes.unwrap().high, 0.0);
}

#[test]
fn large_doses_on_small_stores_are_split() {
    let mut r = request();
    r.days_since_irrigation = 30;
    r.soil = Some(Soil::Sand);
    assert!(plan(&r).unwrap().split);
    r.days_since_irrigation = 1;
    assert!(!plan(&r).unwrap().split);
}

#[test]
fn nonsense_is_rejected() {
    let mut r = request();
    r.day.tmax_c = 0.0;
    assert!(plan(&r).is_err());
    let mut r = request();
    r.day.tmin_c = f64::NAN;
    assert!(plan(&r).is_err());
    let mut r = request();
    r.flow = Some(Flow::MmPerHour(0.0));
    assert!(plan(&r).is_err());
}

/// The page's test parcel on 2026-12-28, worked by hand from the FAO-56
/// equations with the forecast it was given: ET0 6.24, Kc 0.847, three days
/// make 15.87 mm net, and at 0.95 and 0.90 efficiency 16.70 and 17.63 mm. The
/// high end takes the tabulated Kc 0.85 and 0.70 efficiency: 22.75 mm. Which 4 L/h emitters on a 1 by 3 m grid give in 12.5 to 17 hours.
fn december() -> Request {
    let mut r = request();
    r.day = Day {
        latitude_deg: -30.6052,
        elevation_m: 281.0,
        day_of_year: 363,
        tmin_c: 14.4,
        tmax_c: 29.1,
        dew_c: Some(14.6),
        rh_max: None,
        rh_min: None,
        wind_ms: Some(2.06),
        wind_height_m: 10.0,
        solar_mj_m2: Some(32.62),
    };
    r.flow = Some(Flow::Emitters {
        litres_per_hour: 4.0,
        emitter_spacing_m: 1.0,
        line_spacing_m: 3.0,
    });
    r.soil = None;
    r.days_since_irrigation = 3;
    r
}

#[test]
fn the_engine_matches_the_hand_calculation() {
    let p = plan(&december()).unwrap();
    assert!((p.et0_mm.mid - 6.244).abs() < 0.005, "{}", p.et0_mm.mid);
    assert!((p.kc.mid - 0.847).abs() < 0.001, "{}", p.kc.mid);
    assert!((p.net_mm.mid - 15.87).abs() < 0.02, "{}", p.net_mm.mid);
    let gross = p.gross_mm.unwrap();
    assert!((gross.low - 16.70).abs() < 0.05 && (gross.high - 22.75).abs() < 0.05);
    let minutes = p.minutes.unwrap();
    assert!((minutes.low / 60.0 - 12.53).abs() < 0.03);
    assert!((minutes.high / 60.0 - 17.00).abs() < 0.03);
}

#[test]
fn a_dose_the_roots_cannot_hold_is_divided() {
    let p = plan(&december()).unwrap();
    // Unknown soil under drip: from one irrigation (deep clay) to four (sand).
    assert_eq!(p.turns, (1, 4), "{:?} {:?}", p.store_mm, p.net_mm);
    assert!(p.split);
    assert!(p.net_mm.mid / f64::from(p.turns.1) <= p.store_mm.low);
    assert!(p.net_mm.mid / f64::from(p.turns.1 - 1) > p.store_mm.low);
    assert_eq!(p.interval_days, 1);

    // A sprinkler on loam wets everything: the same dose fits at once.
    let mut r = december();
    r.system = Some(System::Sprinkler);
    r.soil = Some(Soil::Loam);
    let p = plan(&r).unwrap();
    assert_eq!((p.turns, p.split), ((1, 1), false));
}

#[test]
fn no_more_is_asked_for_than_the_root_zone_can_have_lost() {
    let mut r = december();
    r.soil = Some(Soil::Sand);
    r.days_since_irrigation = 60;
    let p = plan(&r).unwrap();
    // Sand holds at most 0.11 of its volume: 110 mm in a metre of roots.
    assert!(p.capped);
    assert!((p.net_mm.high - 110.0).abs() < 1e-9, "{}", p.net_mm.high);
    r.days_since_irrigation = 3;
    assert!(!plan(&r).unwrap().capped);
}

#[test]
fn nothing_needed_means_no_irrigations() {
    let mut r = december();
    r.rain_mm = 80.0;
    let p = plan(&r).unwrap();
    assert_eq!((p.turns, p.split), ((0, 0), false));
}
