// Today's forecast for the farmer's parcel. The only thing sent is a position rounded to a
// tenth of a degree, about 11 km: for the farmer's parcel only when a button is pressed, and on
// opening the page for the example parcel, whose position is the same for every reader.
import type { WaterRequest } from "./engine.ts";

const FIELDS = [
  ["temperature_2m_min", "tmin_c"],
  ["temperature_2m_max", "tmax_c"],
  ["dew_point_2m_mean", "dew_c"],
  ["wind_speed_10m_mean", "wind_ms"],
  ["shortwave_radiation_sum", "solar_mj_m2"],
] as const;

export function forecastUrl(lat: number, lon: number): string {
  const q = new URLSearchParams({
    latitude: lat.toFixed(1),
    longitude: lon.toFixed(1),
    daily: FIELDS.map((f) => f[0]).join(","),
    wind_speed_unit: "ms",
    timezone: "auto",
    forecast_days: "1",
  });
  return `https://api.open-meteo.com/v1/forecast?${q}`;
}

function dayOfYear(date: string): number {
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${date.slice(0, 4)}-01-01T00:00:00Z`)) / 86_400_000 + 1;
}

export interface Forecast {
  /** The day it is for, local to the parcel. */
  date: string;
  /** When it was asked, milliseconds since the epoch. */
  asked: number;
  day: WaterRequest["day"];
}

/** A saved forecast, only while it is still for today in Chile. */
export function readForecast(text: string | null, now: Date): Forecast | null {
  try {
    const f = JSON.parse(text ?? "null") as Forecast | null;
    const today = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" });
    return f !== null && f.date === today && typeof f.day.tmin_c === "number" && typeof f.day.tmax_c === "number" ? f : null;
  } catch {
    return null;
  }
}

/** The first forecast day as `water` wants it. A value the forecast lacks stays unknown. */
export function todayDay(raw: unknown, latitude: number, elevation: number): { date: string; day: WaterRequest["day"] } {
  const daily = (raw as { daily?: Record<string, unknown[]> } | null)?.daily;
  const date = daily?.["time"]?.[0];
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("forecast: no date");
  const day: WaterRequest["day"] = {
    latitude_deg: latitude,
    elevation_m: elevation,
    day_of_year: dayOfYear(date),
    wind_height_m: 10,
  };
  for (const [from, to] of FIELDS) {
    const v = daily?.[from]?.[0];
    day[to] = typeof v === "number" ? v : null;
  }
  if (day.tmin_c === null || day.tmax_c === null) throw new Error("forecast: no temperatures");
  return { date, day };
}
