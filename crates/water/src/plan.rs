//! From evapotranspiration to minutes of irrigation.

use crate::et0::{measured_vapour_kpa, saturation_kpa, wind_at_2m};
use crate::{Crop, Day, Error, Missing, Range, check, et0};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Stage {
    Initial,
    /// Canopy still growing: anywhere between the initial and mid coefficients.
    Development,
    Mid,
    /// Ripening to harvest: anywhere between the mid and end coefficients.
    Late,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum System {
    Drip,
    Micro,
    Sprinkler,
    Furrow,
}

impl System {
    /// Fraction of the applied water that reaches the root zone.
    ///
    /// Central values: table used by INDAP for Chile's irrigation subsidy law
    /// 18.450 (drip 0.90, micro 0.85, sprinkler 0.75) and FAO training manual 4,
    /// annex I (surface 0.60). Ends: Kansas State Research and Extension
    /// MF2243, table 1.
    #[must_use]
    pub fn efficiency(self) -> Range {
        let (low, mid, high) = match self {
            Self::Drip => (0.70, 0.90, 0.95),
            Self::Micro => (0.75, 0.85, 0.95),
            Self::Sprinkler => (0.65, 0.75, 0.85),
            Self::Furrow => (0.50, 0.60, 0.90),
        };
        Range { low, mid, high }
    }

    /// Share of the ground the system wets, `(low, high)`: FAO-56 table 20
    /// (trickle 0.3 to 0.4, furrows 0.3 to 1.0, sprinklers 1.0). The table has
    /// no micro-sprinkler row, so it spans trickle to sprinkler.
    fn wetted(self) -> (f64, f64) {
        match self {
            Self::Drip => (0.3, 0.4),
            Self::Micro | Self::Furrow => (0.3, 1.0),
            Self::Sprinkler => (1.0, 1.0),
        }
    }
}

/// How fast the system applies water.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Flow {
    MmPerHour(f64),
    Emitters {
        litres_per_hour: f64,
        /// Distance between emitters along a line.
        emitter_spacing_m: f64,
        /// Distance between lines. With two lines per row, half the row spacing.
        line_spacing_m: f64,
    },
}

impl Flow {
    fn mm_per_hour(self) -> Result<f64, Error> {
        let rate = match self {
            Self::MmPerHour(rate) => rate,
            Self::Emitters {
                litres_per_hour,
                emitter_spacing_m,
                line_spacing_m,
            } => {
                check("emitter_spacing_m", emitter_spacing_m, 0.05, 30.0)?;
                check("line_spacing_m", line_spacing_m, 0.05, 30.0)?;
                litres_per_hour / (emitter_spacing_m * line_spacing_m)
            }
        };
        check("flow", rate, 0.05, 500.0)?;
        Ok(rate)
    }
}

/// Soil texture classes of FAO-56 table 19.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Soil {
    Sand,
    LoamySand,
    SandyLoam,
    Loam,
    SiltLoam,
    ClayLoam,
    Clay,
}

impl Soil {
    /// Range of water available to plants, m3 per m3 (table 19). Table 19 has
    /// no clay loam row; its silty clay loam row is used.
    fn available(self) -> (f64, f64) {
        match self {
            Self::Sand => (0.05, 0.11),
            Self::LoamySand => (0.06, 0.12),
            Self::SandyLoam => (0.11, 0.15),
            Self::Loam => (0.13, 0.18),
            Self::SiltLoam => (0.13, 0.19),
            Self::ClayLoam => (0.13, 0.18),
            Self::Clay => (0.12, 0.20),
        }
    }
}

const DAY_MIN: f64 = 24.0 * 60.0;

/// Below this chance a forecast rain is not waited for, percent. This and
/// `RAIN_SHARE` are cautious choices of ours, not measurements. They decide
/// only whether waiting is worth it: the crop's safety does not rest on them.
const RAIN_CHANCE: f64 = 70.0;
/// Share of the forecast rain that is counted on.
const RAIN_SHARE: f64 = 0.5;
/// Room kept for a hotter tomorrow: the two days must fit in the smallest store
/// even if the crop's use rises by this factor, which also lowers the share of
/// the soil water it can take without stress (table 22, note 2).
const HOTTER: f64 = 1.5;

/// How far the card's figure may be off, percent. PROVISIONAL. It covers one
/// thing: ET0 from the day-ahead forecast against the station that day, 6235
/// station days at six Limari stations, 2024 to 2026; 80 % of days fell between
/// 0.71 and 1.22 of the forecast (`examples/forecast_et0.rs`). It leaves out
/// the crop coefficient, the soil, the real efficiency and flow of the system,
/// rain, and places outside that valley.
pub const ERROR_PCT: f64 = 30.0;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Request {
    pub day: Day,
    pub crop: &'static Crop,
    pub stage: Stage,
    pub system: Option<System>,
    pub flow: Option<Flow>,
    pub soil: Option<Soil>,
    /// Days of demand to replace.
    pub days_since_irrigation: u32,
    /// Rain since the last irrigation.
    pub rain_mm: f64,
    /// Rain forecast for today, mm, and the chance of it, percent.
    pub rain_forecast_mm: Option<f64>,
    pub rain_chance_pct: Option<f64>,
    /// What the root zone was left short of before today, mm, from a record of
    /// past days' real weather and irrigation. With it,
    /// `days_since_irrigation` is not used.
    pub owed_mm: Option<f64>,
    /// Crop use of the last days, mm per day, from the weather there really was.
    pub recent_etc_mm: Option<f64>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Plan {
    /// Reference evapotranspiration, mm per day.
    pub et0_mm: Range,
    pub kc: Range,
    /// Crop evapotranspiration, mm per day.
    pub etc_mm: Range,
    /// Water the root zone is short of, mm.
    pub net_mm: Range,
    /// Water to apply today, mm. `None` without a system. When the shortfall
    /// does not fit in the wetted soil this is one day's use, and no figure in
    /// the range is below the central use.
    pub gross_mm: Option<Range>,
    /// Today's running time, all pulses together. `None` without a system and
    /// a flow.
    pub minutes: Option<Range>,
    /// Water the roots can use before the crop suffers, mm.
    pub raw_mm: Range,
    /// Water the wetted part of the root zone takes in one irrigation without
    /// draining, mm: `raw_mm` times the wetted share of the system. Applying
    /// this to a drip system is an approximation: table 20 is given by FAO-56
    /// for evaporation.
    pub store_mm: Range,
    /// Net water put back today, mm: `gross_mm` before the system's losses.
    pub today_mm: Range,
    /// Central application efficiency of the system.
    pub efficiency: Option<f64>,
    /// Runs to divide today's water into, so that none leaves more in the soil
    /// than the smallest store. 0 when nothing is needed.
    pub pulses: u32,
    /// The shortfall is larger than what is applied today.
    pub partial: bool,
    /// False when the central running time is more than 24 hours at this flow:
    /// the system cannot keep up with the crop. No wait between pulses is assumed.
    pub fits: bool,
    /// The demand added up to more than the root zone can have lost, and was cut
    /// to that (equation 86).
    pub capped: bool,
    /// Rain is expected and the soil can stand a day without it: do nothing
    /// today. The figures are then what to apply tomorrow if it did not rain.
    pub wait: bool,
    /// The real use of the last days is more than the system gives in 24 hours:
    /// the figure is all it can do, and the crop goes short.
    pub falls_short: bool,
    /// Days a full wetted root zone lasts at today's use before the crop goes thirsty, on an
    /// average soil of the class: `store_mm.mid` over the day's demand, or the poorest soil
    /// (`store_mm.low`) when the soil is not known. 0 when nothing is used.
    pub holds_days: f64,
    pub missing: Vec<Missing>,
}

/// A tabulated coefficient corrected for wind and dryness (equations 62 and 65).
fn adjusted(table: f64, height_m: f64, day: &Day) -> Option<f64> {
    let wind = wind_at_2m(day.wind_ms?, day.wind_height_m).clamp(1.0, 6.0);
    let rh_min = day
        .rh_min
        .or_else(|| measured_vapour_kpa(day).map(|ea| 100.0 * ea / saturation_kpa(day.tmax_c)))?;
    let rh_min = rh_min.clamp(20.0, 80.0);
    let change = (0.04 * (wind - 2.0) - 0.004 * (rh_min - 45.0)) * libm::pow(height_m / 3.0, 0.3);
    Some(table + change)
}

/// The tabulated coefficient and, when wind and humidity allow, the corrected
/// one. The central value is the corrected one.
fn coefficient(crop: &Crop, stage: Stage, day: &Day) -> Range {
    let [initial, table_mid, table_end] = crop.kc;
    let correct = !crop.local;
    let mid = if correct {
        adjusted(table_mid, crop.height_m, day).unwrap_or(table_mid)
    } else {
        table_mid
    };
    let in_chile = |v: f64| crop.chile_mid.map_or(v, |[low, high]| v.clamp(low, high));
    let (table_mid, mid) = (in_chile(table_mid), in_chile(mid));
    // Equation 65 applies only to end values of at least 0.45.
    let end = if correct && table_end >= 0.45 {
        adjusted(table_end, crop.height_m, day).unwrap_or(table_end)
    } else {
        table_end
    };
    let (values, central) = match stage {
        Stage::Initial => (vec![initial], initial),
        Stage::Development => (vec![initial, table_mid, mid], (initial + mid) / 2.0),
        Stage::Mid => (vec![table_mid, mid], mid),
        Stage::Late => (vec![table_mid, mid, table_end, end], (mid + end) / 2.0),
    };
    Range {
        low: values.iter().copied().fold(central, f64::min),
        mid: central,
        high: values.iter().copied().fold(central, f64::max),
    }
}

/// Readily available water, mm (equations 82 and 83, depletion corrected for
/// demand as in table 22, note 2). An unknown soil spans sand to silt loam.
fn readily_available(crop: &Crop, soil: Option<Soil>, etc: f64) -> Range {
    let (low, high) = soil.map_or_else(
        || (Soil::Sand.available().0, Soil::Clay.available().1),
        Soil::available,
    );
    let depletion = (crop.depletion + 0.04 * (5.0 - etc)).clamp(0.1, 0.8);
    let depth = 1000.0 * crop.root_m * depletion;
    Range {
        low: low * depth,
        mid: (low + high) / 2.0 * depth,
        high: high * depth,
    }
}

/// Water to replace and how long to run the system.
pub fn plan(request: &Request) -> Result<Plan, Error> {
    let mut days = f64::from(request.days_since_irrigation);
    check("days_since_irrigation", days, 0.0, 60.0)?;
    check("rain_mm", request.rain_mm, 0.0, 2000.0)?;
    let reference = et0(&request.day)?;
    let mut missing = reference.missing;
    let et0_mm = reference.mm;
    let kc = coefficient(request.crop, request.stage, &request.day);
    let etc_mm = Range {
        low: kc.low * et0_mm.low,
        mid: kc.mid * et0_mm.mid,
        high: kc.high * et0_mm.high,
    };
    // Rain up to 0.2 ET0 evaporates (chapter 8), and that much of any rain is taken off:
    // counting it whole from there on made the figure jump.
    let rain = (request.rain_mm - 0.2 * et0_mm.mid).max(0.0);
    let raw_mm = readily_available(request.crop, request.soil, etc_mm.mid);
    let (wet_low, wet_high) = request.system.map_or((1.0, 1.0), System::wetted);
    let store_mm = Range {
        low: raw_mm.low * wet_low,
        mid: raw_mm.mid * (wet_low + wet_high) / 2.0,
        high: raw_mm.high * wet_high,
    };
    // Wait for rain only if, should it fail, tomorrow's shortfall still fits in
    // the smallest store: a forecast that misses must not leave the crop short.
    let expected = match (request.rain_forecast_mm, request.rain_chance_pct) {
        (Some(mm), Some(chance)) => {
            check("rain_forecast_mm", mm, 0.0, 2000.0)?;
            check("rain_chance_pct", chance, 0.0, 100.0)?;
            if chance >= RAIN_CHANCE {
                (RAIN_SHARE * mm - 0.2 * et0_mm.mid).max(0.0)
            } else {
                0.0
            }
        }
        _ => 0.0,
    };
    // The record knows what was really used; the forecast counts only as far as
    // it exceeds that by more than its own error.
    let owed = request.owed_mm;
    if let Some(mm) = owed {
        check("owed_mm", mm, 0.0, 2000.0)?;
    }
    let demand = match (owed, request.recent_etc_mm) {
        (Some(_), Some(recent)) => {
            check("recent_etc_mm", recent, 0.0, 30.0)?;
            recent.max(etc_mm.mid / (1.0 + ERROR_PCT / 100.0))
        }
        _ => etc_mm.mid,
    };
    // Days of demand the figure covers, and what was already owed.
    let carried = owed.unwrap_or(0.0);
    let held = if owed.is_some() { 1.0 } else { days };
    let wait = expected >= demand
        && HOTTER * demand * (held + 1.0) + carried - rain
            <= readily_available(request.crop, request.soil, HOTTER * demand).low * wet_low;
    if wait {
        days += 1.0;
    }
    // The root zone cannot be short of more than it holds (equations 82 and 86).
    let largest = request
        .soil
        .map_or(Soil::Clay.available().1, |s| s.available().1);
    let total_mm = 1000.0 * largest * request.crop.root_m;
    let held = if owed.is_some() {
        if wait { 2.0 } else { 1.0 }
    } else {
        days
    };
    let each = |etc: f64| {
        let used = if owed.is_some() { demand } else { etc };
        used * held + carried - rain
    };
    let capped = each(etc_mm.mid) > total_mm;
    let short = |etc: f64| each(etc).clamp(0.0, total_mm);
    let net_mm = Range {
        low: short(etc_mm.low),
        mid: short(etc_mm.mid),
        high: short(etc_mm.high),
    };
    // With a record the crop's real use also says how much the soil can give up,
    // so the pulses are sized with it.
    let store_mm = if owed.is_some() {
        let raw = readily_available(request.crop, request.soil, demand);
        Range {
            low: raw.low * wet_low,
            mid: raw.mid * (wet_low + wet_high) / 2.0,
            high: raw.high * wet_high,
        }
    } else {
        store_mm
    };
    let rate = request.flow.map(Flow::mm_per_hour).transpose()?;
    // Net water this system can put back in a day.
    let a_day = rate
        .zip(request.system)
        .map(|(rate, system)| rate * 24.0 * system.efficiency().mid);
    // What goes in today is never more than what is missing, and never less than the day's
    // use or than one application the wetted soil can take. That application is sized with the
    // tabulated depletion, not the one corrected for demand, or a hotter day would ask for
    // less. With a record what is owed comes back up to the largest store on top of the day's
    // use. A system that keeps up with the forecast never runs past 24 hours.
    let (dry, wetter) = request.soil.map_or((Soil::Sand, Soil::Clay), |s| (s, s));
    let depth = 1000.0 * request.crop.root_m * request.crop.depletion;
    let (one_low, one_high) = (
        dry.available().0 * depth * wet_low,
        wetter.available().1 * depth * wet_high,
    );
    let ceiling = a_day.map_or(f64::INFINITY, |d| d.max(etc_mm.mid));
    let goes_in = |missing: f64, use_today: f64| {
        let most = if owed.is_some() {
            demand + one_high
        } else {
            one_low.max(use_today)
        };
        missing.min(most).min(ceiling)
    };
    let today = Range {
        low: goes_in(net_mm.low, etc_mm.low),
        mid: goes_in(net_mm.mid, etc_mm.mid),
        high: goes_in(net_mm.high, etc_mm.high),
    };
    let partial = net_mm.mid > today.mid;
    let falls_short = owed.is_some() && a_day.is_some_and(|d| demand > d && today.mid <= d);

    // Every figure uses the central efficiency, the one the page states: a range
    // of efficiencies made the high end waste water and the low end starve. No
    // figure is below the central use.
    let gross_mm = request.system.map(|system| {
        let efficiency = system.efficiency().mid;
        Range {
            low: today.mid / efficiency,
            mid: today.mid / efficiency,
            high: today.high / efficiency,
        }
    });
    if request.system.is_none() {
        missing.push(Missing::System);
    }
    if rate.is_none() {
        missing.push(Missing::Flow);
    }
    let minutes = gross_mm.zip(rate).map(|(gross, rate)| Range {
        low: gross.low / rate * 60.0,
        mid: gross.mid / rate * 60.0,
        high: gross.high / rate * 60.0,
    });
    // "Cannot keep up" is said only when the central need is over a day; the
    // high end of a system that does keep up stops at 24 hours.
    let fits = minutes.is_none_or(|m| m.mid <= DAY_MIN + 1e-6);
    let minutes = minutes.map(|m| Range {
        high: if fits { m.high.min(DAY_MIN) } else { m.high },
        ..m
    });
    let gross_mm = gross_mm.zip(minutes).map_or(gross_mm, |(g, m)| {
        let rate = g.mid / m.mid;
        Some(Range {
            high: if m.mid > 0.0 { rate * m.high } else { g.high },
            ..g
        })
    });

    if request.soil.is_none() {
        missing.push(Missing::Soil);
    }
    let pulses = (today.mid / store_mm.low).ceil() as u32;
    // Someone who does not know their soil is warned of thirst as for the poorest one.
    let store_for_thirst = if request.soil.is_some() {
        store_mm.mid
    } else {
        store_mm.low
    };
    let holds_days = if demand > 0.0 {
        store_for_thirst / demand
    } else {
        0.0
    };

    Ok(Plan {
        et0_mm,
        kc,
        etc_mm,
        net_mm,
        gross_mm,
        minutes,
        raw_mm,
        store_mm,
        today_mm: today,
        efficiency: request.system.map(|s| s.efficiency().mid),
        pulses,
        partial,
        fits,
        capped,
        wait,
        falls_short,
        holds_days,
        missing,
    })
}
