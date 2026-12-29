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
        rain_forecast_mm: None,
        rain_chance_pct: None,
        owed_mm: None,
        recent_etc_mm: None,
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
    // The low end is the central need: no figure on the card is below it.
    assert!((p.minutes.unwrap().low - p.minutes.unwrap().mid).abs() < 1e-9);
    assert!(p.minutes.unwrap().mid <= p.minutes.unwrap().high);
    assert!(p.missing.is_empty());
}

#[test]
fn climate_adjustment_follows_box_14() {
    // Box 14: wheat, sub-humid (RHmin 45), 4 m/s gives +0.05 for a 1 m crop.
    // Table grapes are 2 m tall: 0.08 * (2/3)^0.3 = 0.071.
    let mut r = request();
    // FAO-56 alone: without the range used in Chile.
    let mut fao = *Crop::from_id("table_grape").unwrap();
    fao.chile_mid = None;
    r.crop = Box::leak(Box::new(fao));
    r.day.rh_min = Some(45.0);
    r.day.wind_ms = Some(4.0);
    r.day.wind_height_m = 2.0;
    let kc = plan(&r).unwrap().kc;
    assert!((kc.mid - 0.921).abs() < 0.002, "{}", kc.mid);
    assert!((kc.low - 0.85).abs() < 1e-12);
}

#[test]
fn the_mid_season_value_keeps_to_what_chile_uses() {
    let mut r = request();
    r.day.rh_min = Some(45.0);
    r.day.wind_ms = Some(4.0);
    r.day.wind_height_m = 2.0;
    // FAO-56 gives 0.92 here; the CNR accepts 1.00 to 1.30 for table grapes.
    assert!((plan(&r).unwrap().kc.mid - 1.0).abs() < 1e-12);
    // INIA's avocado is used as measured, whatever the wind.
    r.crop = Crop::from_id("avocado").unwrap();
    assert!((plan(&r).unwrap().kc.mid - 0.75).abs() < 1e-12);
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
/// make 15.87 mm net. That does not fit under drip emitters, so today takes one
/// day's use: 5.29 mm net, 5.87 mm at 0.90 efficiency, and at most with the
/// tabulated Kc 0.85 x 6.24 / 0.90 = 5.89 mm. 4 L/h emitters on a 1 by 3 m
/// grid give that in 4.4 hours.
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
    // FAO-56 corrected would be 0.847; the floor used in Chile is 1.00.
    assert!((p.kc.mid - 1.0).abs() < 1e-12, "{}", p.kc.mid);
    assert!((p.net_mm.mid - 18.73).abs() < 0.02, "{}", p.net_mm.mid);
    let gross = p.gross_mm.unwrap();
    assert!((gross.low - 6.94).abs() < 0.02, "{}", gross.low);
    assert!((gross.high - 6.94).abs() < 0.02, "{}", gross.high);
    let minutes = p.minutes.unwrap();
    assert!((minutes.low / 60.0 - 5.20).abs() < 0.03);
    assert!((minutes.high / 60.0 - 5.20).abs() < 0.03);
}

/// Whatever the soil, a farmer behind on water is never told to apply less than
/// the crop uses in a day, and no pulse leaves more than the wetted soil holds.
#[test]
fn todays_water_covers_todays_use_on_every_soil_and_system() {
    let soils = [
        None,
        Some(Soil::Sand),
        Some(Soil::LoamySand),
        Some(Soil::SandyLoam),
        Some(Soil::Loam),
        Some(Soil::SiltLoam),
        Some(Soil::ClayLoam),
        Some(Soil::Clay),
    ];
    let systems = [
        System::Drip,
        System::Micro,
        System::Sprinkler,
        System::Furrow,
    ];
    for soil in soils {
        for system in systems {
            for days in [1, 3, 10, 30] {
                let mut r = december();
                (r.soil, r.system, r.days_since_irrigation) = (soil, Some(system), days);
                let p = plan(&r).unwrap();
                let gross = p.gross_mm.unwrap();
                let pulses = f64::from(p.pulses);
                let at = format!("{soil:?} {system:?} {days}: {gross:?} in {pulses}");
                assert!(gross.low >= p.etc_mm.mid.min(p.net_mm.mid) - 1e-9, "{at}");
                let most_net = p.today_mm.mid;
                assert!(most_net / pulses <= p.store_mm.low + 1e-9, "{at}");
            }
        }
    }
}

#[test]
fn sand_takes_the_days_use_in_pulses() {
    let mut r = december();
    r.soil = Some(Soil::Sand);
    let p = plan(&r).unwrap();
    assert_eq!((p.pulses, p.partial, p.fits), (2, true, true), "{p:?}");
    // The case reported: drip on sand must give at least 5.29 / 0.90 mm.
    assert!(p.gross_mm.unwrap().low >= p.etc_mm.mid / 0.90 - 1e-9);
}

#[test]
fn a_system_too_small_for_the_day_is_said_to_be_so() {
    let mut r = december();
    r.flow = Some(Flow::Emitters {
        litres_per_hour: 1.0,
        emitter_spacing_m: 2.0,
        line_spacing_m: 5.0,
    });
    let p = plan(&r).unwrap();
    // 0.1 mm/h: more than two days of running for one day's use.
    assert!(!p.fits);
    assert!(p.minutes.unwrap().low > 24.0 * 60.0);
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
    assert_eq!((p.pulses, p.partial), (0, false));
}

#[test]
fn rain_is_waited_for_only_when_a_miss_does_no_harm() {
    let mut r = december();
    r.system = Some(System::Sprinkler);
    r.soil = Some(Soil::Loam);
    r.days_since_irrigation = 1;
    let dry = plan(&r).unwrap();
    (r.rain_forecast_mm, r.rain_chance_pct) = (Some(30.0), Some(90.0));
    let p = plan(&r).unwrap();
    // Wait, and tomorrow without rain owes two days.
    assert!(p.wait);
    assert!((p.net_mm.mid - 2.0 * p.etc_mm.mid).abs() < 1e-9);
    assert!(p.net_mm.mid <= p.store_mm.low && p.pulses == 1);
    // Unlikely, or too little: water as if there were no forecast.
    for (mm, chance) in [(30.0, 50.0), (6.0, 100.0)] {
        (r.rain_forecast_mm, r.rain_chance_pct) = (Some(mm), Some(chance));
        assert_eq!(plan(&r).unwrap(), dry);
    }
    // Sand under drip cannot stand a day: rain or not, the full figure today.
    let mut r = december();
    r.soil = Some(Soil::Sand);
    r.days_since_irrigation = 1;
    let dry = plan(&r).unwrap();
    (r.rain_forecast_mm, r.rain_chance_pct) = (Some(100.0), Some(100.0));
    assert_eq!(plan(&r).unwrap(), dry);
}

#[test]
fn a_record_repays_what_past_days_left_short() {
    let mut r = december();
    r.days_since_irrigation = 1;
    r.owed_mm = Some(0.0);
    r.recent_etc_mm = Some(5.29);
    let even = plan(&r).unwrap();
    assert!((even.net_mm.mid - 5.29).abs() < 1e-9);
    // Owed water comes on top, and no more than a store of it in one day.
    r.owed_mm = Some(3.0);
    let p = plan(&r).unwrap();
    assert!((p.net_mm.mid - 8.29).abs() < 1e-9);
    assert!((p.today_mm.mid - 8.29).abs() < 1e-9);
    assert!(p.today_mm.mid / f64::from(p.pulses) <= p.store_mm.low + 1e-9);
    // A forecast 30 % under the real weather does not lower the figure.
    r.day.tmax_c = 20.0;
    r.day.solar_mj_m2 = Some(20.0);
    assert!((plan(&r).unwrap().net_mm.mid - 8.29).abs() < 1e-9);
}

#[test]
fn when_the_real_use_outgrows_the_system_it_runs_all_day_and_says_so() {
    let mut r = december();
    r.days_since_irrigation = 1;
    r.flow = Some(Flow::MmPerHour(0.3));
    r.owed_mm = Some(2.0);
    // 0.3 mm/h at 0.90 puts back 6.48 mm a day: enough for the forecast 5.29.
    r.recent_etc_mm = Some(8.0);
    let p = plan(&r).unwrap();
    assert!(p.fits && p.falls_short);
    assert!((p.minutes.unwrap().mid - 24.0 * 60.0).abs() < 1e-6);
}

/// Table grape on loam under drip, by hand: available water 0.13 to 0.18 (middle 0.155), roots
/// 1 m, depletion 0.35 + 0.04 (5 - use) (equation in chapter 8), drip wets 0.3 to 0.4 (0.35).
#[test]
fn a_full_root_zone_lasts_the_days_worked_by_hand() {
    let mut asked = request();
    asked.crop = Crop::from_id("table_grape").unwrap();
    asked.soil = Some(Soil::Loam);
    asked.system = Some(System::Drip);
    let out = plan(&asked).unwrap();
    let used = out.etc_mm.mid;
    let fraction = (0.35 + 0.04 * (5.0 - used)).clamp(0.1, 0.8);
    let by_hand = 1000.0 * 0.155 * 1.0 * fraction * 0.35 / used;
    assert!(
        (out.holds_days - by_hand).abs() < 1e-9,
        "{} {by_hand}",
        out.holds_days
    );
}

/// Example 18 on a still day, by hand with FAO's own intermediate figures (slope 0.122, gamma
/// 0.0666, net radiation 13.28, vapour deficit 0.588, mean 16.9) and u2 at its floor of 0.5 m/s:
/// (0.408 x 0.122 x 13.28 + 0.0666 x 900 / 289.9 x 0.5 x 0.588) / (0.122 + 0.0666 x 1.17) = 3.61.
/// With no wind at all the figure would be 3.51.
#[test]
fn a_still_day_is_computed_with_half_a_metre_a_second_of_wind() {
    let with = |speed: f64| {
        let mut day = uccle();
        day.wind_ms = Some(speed);
        day.wind_height_m = 2.0;
        et0(&day).unwrap().mm
    };
    let still = with(0.0);
    assert!((still.mid - 3.61).abs() < 0.02, "{}", still.mid);
    assert_eq!((still.low, still.high), (still.mid, still.mid));
    assert_eq!(with(0.3), still);
    // Equation 47 at 2 m is not exactly 1.
    assert!((with(0.5).mid - still.mid).abs() < 1e-3);
    assert!(with(0.6).mid > still.mid);
    // The floor is on the wind at 2 m: 0.6 m/s at 10 m is 0.45 m/s there.
    let mut high = uccle();
    high.wind_ms = Some(0.6);
    assert_eq!(et0(&high).unwrap().mm, still);
}

/// The crops added for small farms, typed again from FAO-56 tables 12 (height, Kc) and 22 (lower
/// end of the root depth, depletion): a slip in either copy shows.
#[test]
fn small_farm_crops_hold_the_printed_values() {
    for (id, kc, height, root, p) in [
        ("maize", [0.30, 1.20, 0.60], 2.0, 1.0, 0.55),
        ("sweet_corn", [0.30, 1.15, 1.05], 1.5, 0.8, 0.50),
        ("dry_bean", [0.40, 1.15, 0.35], 0.4, 0.6, 0.45),
        ("green_bean", [0.50, 1.05, 0.90], 0.4, 0.5, 0.45),
        ("onion", [0.70, 1.05, 0.75], 0.4, 0.3, 0.30),
        ("lettuce", [0.70, 1.00, 0.95], 0.3, 0.3, 0.30),
        ("squash", [0.50, 1.00, 0.80], 0.4, 1.0, 0.35),
        ("zucchini", [0.50, 0.95, 0.75], 0.3, 0.6, 0.50),
    ] {
        let crop = riegocero_water::Crop::from_id(id).unwrap();
        assert_eq!(
            (crop.kc, crop.height_m, crop.root_m, crop.depletion),
            (kc, height, root, p),
            "{id}"
        );
        assert!(!crop.local, "{id}");
    }
}

/// Furrows: 45 of every 100 litres reach the roots, the figure the Comisión Nacional de Riego
/// uses (DATA.md), between the 40 and 70 that INIA gives.
#[test]
fn furrows_take_the_chilean_efficiency() {
    let mut r = december();
    r.system = Some(System::Furrow);
    r.flow = Some(Flow::MmPerHour(10.0));
    r.soil = Some(Soil::Loam);
    let p = plan(&r).unwrap();
    assert_eq!(p.efficiency, Some(0.45));
    // Every figure uses the central value: what is put back today, over 0.45.
    let gross = p.gross_mm.unwrap();
    assert!(
        (gross.mid - p.today_mm.mid / 0.45).abs() < 1e-9,
        "{gross:?} {:?}",
        p.today_mm
    );
    assert!(
        (gross.low - p.today_mm.mid / 0.45).abs() < 1e-9,
        "{gross:?} {:?}",
        p.today_mm
    );
    // At 10 mm an hour, as long as that depth takes.
    let minutes = p.minutes.unwrap();
    assert!((minutes.mid - gross.mid * 6.0).abs() < 1e-9, "{minutes:?}");
}
