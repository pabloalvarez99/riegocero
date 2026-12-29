//! Properties over random but possible days, parcels and histories. The numbers in the names are
//! those of `docs/invariants.md`; `continuity` is the added one. A few cases with a fixed seed in
//! the gate; `scripts/properties-long.sh` runs many, with a new seed.
//!
//! `known_*` keeps the small cases that once failed.

use proptest::prelude::*;
use proptest::test_runner::{RngSeed, TestRunner};
use std::cell::Cell;

use riegocero_water::{CROPS, Crop, Day, Flow, Plan, Request, Soil, Stage, System, plan};

fn config(fast: u32) -> ProptestConfig {
    let times: u32 = std::env::var("PROPERTIES_TIMES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(1);
    ProptestConfig {
        cases: fast * times,
        max_global_rejects: 100_000,
        failure_persistence: None,
        rng_seed: if times == 1 {
            RngSeed::Fixed(20_261_229)
        } else {
            RngSeed::Random
        },
        ..ProptestConfig::default()
    }
}

/// Water available to plants, FAO-56 table 19, written here again so that the engine is not its
/// own judge. Unknown spans sand to clay.
fn available(soil: Option<Soil>) -> (f64, f64) {
    match soil {
        None => (0.05, 0.20),
        Some(Soil::Sand) => (0.05, 0.11),
        Some(Soil::LoamySand) => (0.06, 0.12),
        Some(Soil::SandyLoam) => (0.11, 0.15),
        Some(Soil::Loam | Soil::ClayLoam) => (0.13, 0.18),
        Some(Soil::SiltLoam) => (0.13, 0.19),
        Some(Soil::Clay) => (0.12, 0.20),
    }
}

const SOILS: [Soil; 7] = [
    Soil::Sand,
    Soil::LoamySand,
    Soil::SandyLoam,
    Soil::Loam,
    Soil::SiltLoam,
    Soil::ClayLoam,
    Soil::Clay,
];

/// The smallest share of the ground the system wets (FAO-56 table 20).
fn wetted(system: Option<System>) -> f64 {
    match system {
        Some(System::Drip | System::Micro | System::Furrow) => 0.3,
        Some(System::Sprinkler) | None => 1.0,
    }
}

fn day() -> impl Strategy<Value = Day> {
    (
        (-45.0..-17.0f64, 0.0..3000.0f64, 1u32..=366),
        (-5.0..25.0f64, 2.0..20.0f64),
        proptest::option::of(0.0..15.0f64),
        proptest::option::of(0.0..10.0f64),
        proptest::option::of(1.0..35.0f64),
    )
        .prop_map(
            |((lat, elevation, doy), (tmin, spread), dry, wind, solar)| Day {
                latitude_deg: lat,
                elevation_m: elevation,
                day_of_year: doy,
                tmin_c: tmin,
                tmax_c: tmin + spread,
                dew_c: dry.map(|d| tmin - d),
                rh_max: None,
                rh_min: None,
                wind_ms: wind,
                wind_height_m: 10.0,
                solar_mj_m2: solar,
            },
        )
}

fn system() -> impl Strategy<Value = System> {
    prop_oneof![
        Just(System::Drip),
        Just(System::Micro),
        Just(System::Sprinkler),
        Just(System::Furrow)
    ]
}

fn emitters() -> impl Strategy<Value = (f64, f64, f64)> {
    (1.0..16.0f64, 0.2..3.0f64, 1.0..6.0f64)
}

fn flow() -> impl Strategy<Value = Flow> {
    emitters().prop_map(|(l, e, s)| Flow::Emitters {
        litres_per_hour: l,
        emitter_spacing_m: e,
        line_spacing_m: s,
    })
}

/// A request without a record of past days and without a rain forecast.
fn request() -> impl Strategy<Value = Request> {
    (
        day(),
        proptest::sample::select(CROPS),
        prop_oneof![
            Just(Stage::Initial),
            Just(Stage::Development),
            Just(Stage::Mid),
            Just(Stage::Late)
        ],
        proptest::option::of(system()),
        proptest::option::of(flow()),
        proptest::option::of(proptest::sample::select(&SOILS[..])),
        0u32..=60,
        prop_oneof![Just(0.0), 0.0..100.0f64],
    )
        .prop_map(
            |(day, crop, stage, system, flow, soil, days, rain)| Request {
                day,
                crop: leak(crop),
                stage,
                system,
                flow,
                soil,
                days_since_irrigation: days,
                rain_mm: rain,
                rain_forecast_mm: None,
                rain_chance_pct: None,
                owed_mm: None,
                recent_etc_mm: None,
            },
        )
}

fn leak(crop: Crop) -> &'static Crop {
    Crop::from_id(crop.id).unwrap()
}

/// The same, with the record the phone keeps.
fn recorded() -> impl Strategy<Value = Request> {
    (request(), 0.0..150.0f64, 0.0..10.0f64).prop_map(|(r, owed, recent)| Request {
        owed_mm: Some(owed),
        recent_etc_mm: Some(recent),
        ..r
    })
}

/// Anything the page can send.
fn anything() -> impl Strategy<Value = Request> {
    (
        prop_oneof![request().boxed(), recorded().boxed()],
        proptest::option::of((0.0..80.0f64, 0.0..100.0f64)),
    )
        .prop_map(|(r, rain)| Request {
            rain_forecast_mm: rain.map(|x| x.0),
            rain_chance_pct: rain.map(|x| x.1),
            ..r
        })
}

/// Runs a property and says, for each of its checks, in how many cases it really had something to
/// compare. A check that almost never does proves nothing: under one case in twenty it fails.
fn check<S: Strategy, const N: usize>(
    test: &str,
    fast: u32,
    names: [&str; N],
    strategy: S,
    case: impl Fn(S::Value) -> Result<[bool; N], TestCaseError>,
) {
    let seen = Cell::new(0u64);
    let hits: [Cell<u64>; N] = std::array::from_fn(|_| Cell::new(0));
    let outcome = TestRunner::new(config(fast)).run(&strategy, |value| {
        let reached = case(value)?;
        seen.set(seen.get() + 1);
        for (hit, yes) in hits.iter().zip(reached) {
            hit.set(hit.get() + u64::from(yes));
        }
        Ok(())
    });
    if let Err(e) = outcome {
        panic!("{e}");
    }
    for (name, hit) in names.iter().zip(&hits) {
        println!("REACH {test} {name} {}/{}", hit.get(), seen.get());
        assert!(
            hit.get() * 20 >= seen.get(),
            "{test}: the check of {name} ran in {} of {} cases",
            hit.get(),
            seen.get()
        );
    }
}

fn run(r: &Request) -> Plan {
    plan(r).unwrap_or_else(|e| panic!("{e}: {r:?}"))
}

/// Net water the card says to put back today.
fn water(r: &Request) -> f64 {
    run(r).today_mm.mid
}

/// Warmer weather never cuts today's water, except by what FAO-56 itself takes off the daily use.
/// Why it can fall: with weak sun and little wind the warmer ground sends out more long-wave heat
/// (and, when the sun is estimated from tmax - tmin, a wider range reads as a clearer sky), so net
/// radiation drops by more than the rest rises. `inv03_the_fall_...` checks one such day against
/// an independent calculation. Between 17 and 45 S, three million random days gave no fall over
/// 0.2 mm a day; further south, in winter and high up, it reaches 0.35.
/// True when the bound asked for anything.
fn not_cut(before: &Request, after: &Request) -> Result<bool, TestCaseError> {
    let (a, b) = (run(before), run(after));
    let fall = (a.etc_mm.mid - b.etc_mm.mid).max(0.0);
    let days = f64::from(before.days_since_irrigation.max(1));
    // With rain, the 0.2 ET0 that evaporates of it falls with ET0 too.
    let evaporated = if before.rain_mm > 0.0 {
        0.2 * (a.et0_mm.mid - b.et0_mm.mid).max(0.0)
    } else {
        0.0
    };
    prop_assert!(fall <= 0.2, "the daily use fell {fall}");
    prop_assert!(
        b.today_mm.mid >= a.today_mm.mid - fall * days - evaporated - 1e-9,
        "{} -> {}, use {} -> {}",
        a.today_mm.mid,
        b.today_mm.mid,
        a.etc_mm.mid,
        b.etc_mm.mid
    );
    Ok(a.today_mm.mid - fall * days - evaporated > 1e-9)
}

fn hotter(r: Request, by: f64) -> Request {
    Request {
        day: Day {
            tmax_c: r.day.tmax_c + by,
            ..r.day
        },
        ..r
    }
}

/// The most the figure may move for 0.1 C, mm.
const PER_TENTH_OF_A_DEGREE: f64 = 2.0;
/// Both figures compared were not nothing.
fn some(a: f64, b: f64) -> bool {
    a > 0.0 || b > 0.0
}

#[test]
fn inv01_every_possible_input_gives_possible_figures() {
    check(
        "inv01_possible",
        512,
        ["ranges", "minutes"],
        anything(),
        |r| {
            let p = run(&r);
            let mut ranges = vec![
                p.et0_mm, p.kc, p.etc_mm, p.net_mm, p.raw_mm, p.store_mm, p.today_mm,
            ];
            ranges.extend(p.gross_mm);
            ranges.extend(p.minutes);
            for x in ranges {
                prop_assert!(
                    x.low.is_finite() && x.mid.is_finite() && x.high.is_finite(),
                    "{p:?}"
                );
                prop_assert!(
                    x.low >= 0.0 && x.low <= x.mid + 1e-6 && x.mid <= x.high + 1e-6,
                    "{x:?} {p:?}"
                );
            }
            prop_assert!(p.holds_days.is_finite() && p.holds_days >= 0.0);
            let timed = p.minutes.filter(|_| p.fits);
            if let Some(m) = timed {
                prop_assert!(m.mid <= 1440.0 + 1e-6 && m.high <= 1440.0 + 1e-6, "{m:?}");
            }
            Ok([true, timed.is_some()])
        },
    );
}

#[test]
fn inv01_a_number_that_is_not_one_is_refused() {
    check(
        "inv01_refused",
        512,
        ["refusal"],
        (request(), 0..6usize),
        |(r, which)| {
            let mut bad = r;
            match which {
                0 => bad.day.tmin_c = f64::NAN,
                1 => bad.day.tmax_c = f64::INFINITY,
                2 => bad.day.latitude_deg = f64::NAN,
                3 => bad.day.elevation_m = f64::NAN,
                4 => bad.day.wind_ms = Some(f64::NAN),
                _ => bad.rain_mm = f64::NAN,
            }
            prop_assert!(plan(&bad).is_err(), "{bad:?}");
            Ok([true])
        },
    );
}

#[test]
fn inv02_a_pulse_fits_the_wetted_roots_and_today_fits_the_root_zone() {
    check("inv02", 512, ["pulse"], anything(), |r| {
        let p = run(&r);
        let used = match (r.owed_mm, r.recent_etc_mm) {
            (Some(_), Some(recent)) => recent.max(p.etc_mm.mid / 1.3),
            _ => p.etc_mm.mid,
        };
        let (low, high) = available(r.soil);
        let depletion = (r.crop.depletion + 0.04 * (5.0 - used)).clamp(0.1, 0.8);
        let store = low * depletion * 1000.0 * r.crop.root_m * wetted(r.system);
        let today = p.today_mm.mid;
        prop_assert_eq!(p.pulses == 0, today == 0.0);
        if p.pulses > 0 {
            prop_assert!(
                today / f64::from(p.pulses) <= store + 1e-9,
                "{} {store} {p:?}",
                today
            );
        }
        prop_assert!(today <= high * 1000.0 * r.crop.root_m + 1e-9, "{today}");
        prop_assert!(today <= p.net_mm.mid + 1e-9);
        Ok([p.pulses > 0])
    });
}

#[test]
fn inv03_a_hotter_day_never_asks_for_less_water() {
    check(
        "inv03_hotter",
        512,
        ["bound"],
        (request(), 0.1..5.0f64),
        |(r, by)| Ok([not_cut(&r, &hotter(r, by))?]),
    );
}

#[test]
fn inv03_a_hotter_day_never_asks_for_less_water_with_a_record() {
    check(
        "inv03_hotter_record",
        512,
        ["bound"],
        (recorded(), 0.1..5.0f64),
        |(r, by)| Ok([not_cut(&r, &hotter(r, by))?]),
    );
}

#[test]
fn inv03_less_rain_never_asks_for_less_water() {
    check(
        "inv03_rain",
        512,
        ["comparison"],
        (request(), 0.1..30.0f64),
        |(r, more)| {
            let wet = Request {
                rain_mm: r.rain_mm + more,
                ..r
            };
            let (dry, wetter) = (water(&r), water(&wet));
            prop_assert!(dry >= wetter - 1e-9, "{dry} < {wetter}");
            Ok([wetter > 0.0])
        },
    );
}

#[test]
fn inv03_a_warmer_day_and_night_never_asks_for_less_water() {
    check(
        "inv03_warmer",
        512,
        ["bound"],
        (anything(), 0.1..5.0f64),
        |(r, by)| {
            let r = Request {
                rain_forecast_mm: None,
                rain_chance_pct: None,
                ..r
            };
            let warm = Request {
                day: Day {
                    tmin_c: r.day.tmin_c + by,
                    tmax_c: r.day.tmax_c + by,
                    ..r.day
                },
                ..r
            };
            Ok([not_cut(&r, &warm)?])
        },
    );
}

#[test]
fn inv03_more_days_or_more_use_never_ask_for_less_water() {
    let input = (recorded(), 1u32..30, 0.01..5.0f64, any::<bool>());
    check(
        "inv03_days_use",
        512,
        ["days", "use"],
        input,
        |(r, days, more, record)| {
            let r = if record {
                r
            } else {
                Request {
                    owed_mm: None,
                    recent_etc_mm: None,
                    ..r
                }
            };
            let later = Request {
                days_since_irrigation: (r.days_since_irrigation + days).min(60),
                ..r
            };
            let used = Request {
                recent_etc_mm: r.recent_etc_mm.map(|x| x + more),
                ..r
            };
            let now = water(&r);
            prop_assert!(
                water(&later) >= now - 1e-9,
                "days: {now} -> {}",
                water(&later)
            );
            prop_assert!(water(&used) >= now - 1e-9, "use: {now} -> {}", water(&used));
            // With a record the days are not read, and without one there is no recent use.
            let by_days =
                !record && later.days_since_irrigation > r.days_since_irrigation && now > 0.0;
            Ok([by_days, record && now > 0.0])
        },
    );
}

#[test]
fn inv04_soil_that_holds_more_never_shortens_the_days_nor_adds_pulses() {
    check("inv04", 512, ["days", "pulses"], request(), |r| {
        let (mut days, mut pulses) = (false, false);
        for a in SOILS {
            for b in SOILS {
                let (x, y) = (available(Some(a)), available(Some(b)));
                if y.0 >= x.0 && y.1 >= x.1 && a != b {
                    let small = run(&Request { soil: Some(a), ..r });
                    let large = run(&Request { soil: Some(b), ..r });
                    prop_assert!(large.holds_days >= small.holds_days - 1e-9, "{a:?} {b:?}");
                    // The engine rounds up: a ratio of 5.000000000000001 is six pulses. One that
                    // only rounding adds is not a pulse the soil caused.
                    let needed = large.today_mm.mid / large.store_mm.low;
                    prop_assert!(
                        large.pulses <= small.pulses || needed <= f64::from(small.pulses) + 1e-9,
                        "{a:?} {} {b:?} {}",
                        small.pulses,
                        large.pulses
                    );
                    days |= large.holds_days > 0.0;
                    pulses |= small.pulses > 0;
                }
            }
        }
        Ok([days, pulses])
    });
}

#[test]
fn inv05_not_knowing_is_said_and_never_allows_a_bigger_pulse() {
    check("inv05_said", 512, ["pulses"], request(), |r| {
        let unknown = run(&Request { soil: None, ..r });
        let mut pulses = false;
        for s in SOILS {
            let known = run(&Request { soil: Some(s), ..r });
            prop_assert!(
                unknown.pulses >= known.pulses,
                "{s:?} {} {}",
                known.pulses,
                unknown.pulses
            );
            pulses |= known.pulses > 0;
        }
        let codes: Vec<_> = unknown.missing.iter().map(|m| m.code()).collect();
        prop_assert!(codes.contains(&"soil"));
        for (absent, name) in [
            (r.day.wind_ms.is_none(), "wind"),
            (r.day.dew_c.is_none(), "humidity"),
            (r.day.solar_mj_m2.is_none(), "solar"),
            (r.system.is_none(), "system"),
            (r.flow.is_none(), "flow"),
        ] {
            prop_assert_eq!(codes.contains(&name), absent, "{}", name);
        }
        prop_assert!(r.system.is_some() || unknown.gross_mm.is_none());
        prop_assert!(unknown.gross_mm.is_some() && r.flow.is_some() || unknown.minutes.is_none());
        Ok([pulses])
    });
}

#[test]
fn inv05_not_knowing_the_soil_never_promises_more_days() {
    check("inv05_days", 512, ["days"], request(), |r| {
        let unknown = run(&Request { soil: None, ..r });
        for s in SOILS {
            let known = run(&Request { soil: Some(s), ..r });
            prop_assert!(
                unknown.holds_days <= known.holds_days + 1e-9,
                "{s:?} {} < {}",
                known.holds_days,
                unknown.holds_days
            );
        }
        Ok([unknown.holds_days > 0.0])
    });
}

#[test]
fn inv09_the_same_flow_in_other_units_gives_the_same_figure() {
    check(
        "inv09",
        512,
        ["minutes"],
        (request(), emitters()),
        |(r, (l, e, s))| {
            let drip = Request {
                flow: Some(Flow::Emitters {
                    litres_per_hour: l,
                    emitter_spacing_m: e,
                    line_spacing_m: s,
                }),
                ..r
            };
            // Litres an hour over square metres are millimetres an hour.
            let rate = l / (e * s);
            let (a, b) = (
                run(&drip),
                run(&Request {
                    flow: Some(Flow::MmPerHour(rate)),
                    ..r
                }),
            );
            prop_assert_eq!(&a, &b);
            let mut timed = false;
            if let (Some(g), Some(m)) = (a.gross_mm, a.minutes) {
                prop_assert!((m.mid * rate / 60.0 - g.mid).abs() < 1e-6, "{m:?} {g:?}");
                timed = m.mid > 0.0;
            }
            Ok([timed])
        },
    );
}

#[test]
fn continuity_a_tenth_of_a_degree_moves_the_water_a_little() {
    check("continuity_degree", 512, ["water"], request(), |r| {
        let (a, b) = (water(&r), water(&hotter(r, 0.1)));
        let room = 1.0 + 0.1 * f64::from(r.days_since_irrigation);
        prop_assert!((a - b).abs() <= room, "{a} -> {b}");
        Ok([some(a, b)])
    });
}

#[test]
fn continuity_a_tenth_of_a_degree_moves_the_water_a_little_with_a_record() {
    check(
        "continuity_degree_record",
        512,
        ["water"],
        recorded(),
        |r| {
            let (a, b) = (water(&r), water(&hotter(r, 0.1)));
            prop_assert!((a - b).abs() <= PER_TENTH_OF_A_DEGREE, "{a} -> {b}");
            Ok([some(a, b)])
        },
    );
}

#[test]
fn continuity_a_little_rain_moves_the_water_a_little() {
    check("continuity_rain", 512, ["water"], request(), |r| {
        let wet = Request {
            rain_mm: r.rain_mm + 0.1,
            ..r
        };
        let (a, b) = (water(&r), water(&wet));
        prop_assert!((a - b).abs() <= 0.1 + 1e-9, "{a} -> {b}");
        Ok([some(a, b)])
    });
}

#[test]
fn continuity_a_little_rain_moves_the_water_a_little_with_a_record() {
    check("continuity_rain_record", 512, ["water"], recorded(), |r| {
        let wet = Request {
            rain_mm: r.rain_mm + 0.1,
            ..r
        };
        let (a, b) = (water(&r), water(&wet));
        prop_assert!((a - b).abs() <= 0.1 + 1e-9, "{a} -> {b}");
        Ok([some(a, b)])
    });
}

#[test]
fn continuity_one_more_day_moves_the_water_at_most_a_days_use() {
    check("continuity_day", 512, ["water"], request(), |r| {
        let later = Request {
            days_since_irrigation: (r.days_since_irrigation + 1).min(60),
            ..r
        };
        let use_mm = run(&r).etc_mm.mid;
        let (a, b) = (water(&r), water(&later));
        prop_assert!((a - b).abs() <= use_mm + 0.1, "{a} -> {b}, use {use_mm}");
        Ok([some(a, b) && later.days_since_irrigation > r.days_since_irrigation])
    });
}

/// A winter day whose use falls when only the maximum rises. The expected figures come from a
/// separate Python calculation written from FAO-56 chapters 3 and 4, which gives 3.88 mm for the
/// manual's example 18 (printed: 3.9).
#[test]
fn inv03_the_fall_of_use_with_warmth_is_what_fao_56_gives() {
    let cool = Day {
        latitude_deg: -45.0,
        elevation_m: 2000.0,
        day_of_year: 178,
        tmin_c: 9.0,
        tmax_c: 11.0,
        dew_c: Some(3.0),
        rh_max: None,
        rh_min: None,
        wind_ms: Some(0.0),
        wind_height_m: 10.0,
        solar_mj_m2: None,
    };
    let warm = Day {
        tmax_c: 16.0,
        ..cool
    };
    for (day, want) in [
        (cool, 0.616_936_912_532_123),
        (warm, 0.521_872_356_797_947_3),
    ] {
        let got = riegocero_water::et0(&day).unwrap().mm.mid;
        assert!((got - want).abs() < 1e-9, "{got} {want}");
    }
}

/// Citrus on loam, drip 4 L/h at 1 x 3 m, seven days without water, on 9 or 10 January.
fn known() -> Request {
    Request {
        day: Day {
            latitude_deg: -30.6052,
            elevation_m: 281.0,
            day_of_year: 10,
            tmin_c: 14.0,
            tmax_c: 23.25,
            dew_c: Some(11.0),
            rh_max: None,
            rh_min: None,
            wind_ms: Some(2.0),
            wind_height_m: 10.0,
            solar_mj_m2: Some(30.0),
        },
        crop: Crop::from_id("citrus").unwrap(),
        stage: Stage::Mid,
        system: Some(System::Drip),
        flow: Some(Flow::Emitters {
            litres_per_hour: 4.0,
            emitter_spacing_m: 1.0,
            line_spacing_m: 3.0,
        }),
        soil: Some(Soil::Loam),
        days_since_irrigation: 7,
        rain_mm: 0.0,
        rain_forecast_mm: None,
        rain_chance_pct: None,
        owed_mm: None,
        recent_etc_mm: None,
    }
}

#[test]
fn known_inv03_a_quarter_of_a_degree_more() {
    let (cool, warm) = (water(&known()), water(&hotter(known(), 0.25)));
    assert!(warm >= cool - 0.1, "{cool} -> {warm}");
}

#[test]
fn known_inv05_unknown_soil_against_sand() {
    let grapes = Request {
        crop: Crop::from_id("table_grape").unwrap(),
        day: Day {
            tmax_c: 29.0,
            ..known().day
        },
        ..known()
    };
    let unknown = run(&Request {
        soil: None,
        ..grapes
    });
    let sand = run(&Request {
        soil: Some(Soil::Sand),
        ..grapes
    });
    assert!(
        unknown.holds_days <= sand.holds_days,
        "{} {}",
        unknown.holds_days,
        sand.holds_days
    );
}

#[test]
fn known_continuity_with_a_record_and_a_small_system() {
    let small = Request {
        day: Day {
            tmax_c: 32.8,
            ..known().day
        },
        flow: Some(Flow::Emitters {
            litres_per_hour: 1.0,
            emitter_spacing_m: 1.0,
            line_spacing_m: 5.0,
        }),
        days_since_irrigation: 1,
        owed_mm: Some(60.0),
        recent_etc_mm: Some(3.0),
        ..known()
    };
    let (a, b) = (water(&small), water(&hotter(small, 0.1)));
    assert!((a - b).abs() <= PER_TENTH_OF_A_DEGREE, "{a} -> {b}");
}
