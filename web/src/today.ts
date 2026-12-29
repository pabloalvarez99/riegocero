// Today's forecast for the farmer's parcel. The only thing sent is a position rounded to a
// tenth of a degree, about 11 km: for the farmer's parcel only when a button is pressed, and on
// opening the page for the example parcel, whose position is the same for every reader.
import type { WaterRequest } from "./engine.ts";
import { chileDay, zoneAt } from "./freshness.ts";

const FIELDS = [
  ["temperature_2m_min", "tmin_c", "°C"],
  ["temperature_2m_max", "tmax_c", "°C"],
  ["dew_point_2m_mean", "dew_c", "°C"],
  ["wind_speed_10m_mean", "wind_ms", "m/s"],
  ["shortwave_radiation_sum", "solar_mj_m2", "MJ/m²"],
  ["precipitation_sum", "rain_forecast_mm", "mm"],
  ["precipitation_probability_max", "rain_chance_pct", "%"],
] as const;

export function forecastUrl(lat: number, lon: number): string {
  const q = new URLSearchParams({
    latitude: lat.toFixed(1),
    longitude: lon.toFixed(1),
    daily: FIELDS.map((f) => f[0]).join(","),
    wind_speed_unit: "ms",
    timezone: zoneAt(lat, lon),
    forecast_days: "1",
    // The weather there really was, to correct what was irrigated by forecast.
    past_days: "14",
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

function dayOfYear(date: string): number {
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000 + 1;
}

export interface Forecast {
  /** The days before, when the answer had them. */
  past?: ReturnType<typeof pastWeather>;
  /** The day it is for, local to the parcel. */
  date: string;
  /** When it was asked, milliseconds since the epoch. */
  asked: number;
  day: WaterRequest["day"];
}

/** A saved forecast, only while it is still for today where the parcel is. */
export function readForecast(text: string | null, now: Date, zone?: string): Forecast | null {
  try {
    const f = JSON.parse(text ?? "null") as Forecast | null;
    return f !== null && f.date === chileDay(now, zone) && typeof f.day.tmin_c === "number" && typeof f.day.tmax_c === "number" ? f : null;
  } catch {
    return null;
  }
}

/**
 * Today's values as `water` wants them. A value the forecast lacks stays unknown; an answer for
 * another day, or with a value in another unit, is refused.
 */
export function todayDay(raw: unknown, latitude: number, elevation: number, now: Date = new Date(), zone?: string): { date: string; day: WaterRequest["day"] } {
  const answer = raw as { daily?: Record<string, unknown[]>; daily_units?: Record<string, unknown> } | null;
  const daily = answer?.daily;
  const date = chileDay(now, zone);
  const at = daily?.["time"]?.indexOf(date) ?? -1;
  if (at < 0) throw new Error("forecast: no date for today");
  const day: WaterRequest["day"] = {
    latitude_deg: latitude,
    elevation_m: elevation,
    day_of_year: dayOfYear(date),
    wind_height_m: 10,
  };
  for (const [from, to, unit] of FIELDS) {
    const v = daily?.[from]?.[at];
    if (v !== undefined && v !== null && answer?.daily_units?.[from] !== unit) throw new Error(`forecast: ${from} is not in ${unit}`);
    day[to] = typeof v === "number" ? v : null;
  }
  if (day.tmin_c === null || day.tmax_c === null) throw new Error("forecast: no temperatures");
  return { date, day };
}

/**
 * The days before today in the same answer: the weather model's analysis of what there was,
 * which is closer to the truth than the forecast and is not a station reading. A day without
 * temperatures is left out.
 */
export function pastWeather(raw: unknown, latitude: number, elevation: number, now: Date = new Date(), zone?: string): { date: string; day: WaterRequest["day"]; rain_mm: number | null }[] {
  const time = (raw as { daily?: { time?: unknown[] } } | null)?.daily?.time ?? [];
  const today = chileDay(now, zone);
  return time.flatMap((date) => {
    if (typeof date !== "string" || date >= today) return [];
    try {
      const at = new Date(`${date}T15:00:00Z`);
      // Mid-afternoon UTC is the same date on all of Chile's clocks.
      const { day } = todayDay(raw, latitude, elevation, at, zone);
      const rain = day.rain_forecast_mm ?? null;
      delete day.rain_forecast_mm;
      delete day.rain_chance_pct;
      return [{ date, day, rain_mm: rain }];
    } catch {
      return [];
    }
  });
}
