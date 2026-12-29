#!/usr/bin/env python3
"""Check the frost forecast against station nights.

  verify_frost.py prepare   cut elevation windows and write the forecast for every station night
  cargo run --release -p riegocero-frost --example station_nights -- $RIEGOCERO_DATA/nights
  verify_frost.py score     fit the correction and score it leaving stations and winters out

A night runs from 22 UTC (18:00 local winter time) to 13 UTC the next day. It is a frost night
when the station's 2 m air temperature goes below 0 C in any of those hours."""

import datetime as dt
import json
import math
import os
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
NIGHTS = ROOT / "nights"
YEARS = [2024, 2025, 2026]  # years with day-ahead forecasts
HOURS = 16
SPIN_UP = 48  # hours before dusk that warm or cool the ground
CELL_M = 200.0
CELLS = 81
METRES_PER_DEGREE = 111_195.0
UTC = dt.timezone.utc


class Dem:
    """Copernicus GLO-30 tiles, one arc second, named by their south-west corner."""

    def __init__(self):
        self.tiles = {}

    def tile(self, south, west):
        if (south, west) not in self.tiles:
            path = ROOT / "dem" / f"S{-south:02d}W{-west:03d}.tif"
            self.tiles[south, west] = np.asarray(Image.open(path), dtype=np.float32)
        return self.tiles[south, west]

    def sample(self, lat, lon):
        """Nearest sample for arrays of coordinates."""
        out = np.zeros(lat.shape, dtype=np.float32)
        south = np.floor(lat).astype(int)
        west = np.floor(lon).astype(int)
        for s, w in {(int(a), int(b)) for a, b in zip(south.ravel(), west.ravel())}:
            here = (south == s) & (west == w)
            tile = self.tile(s, w)
            rows, cols = tile.shape
            r = np.clip(((s + 1 - lat[here]) * rows).round().astype(int), 0, rows - 1)
            c = np.clip(((lon[here] - w) * cols).round().astype(int), 0, cols - 1)
            out[here] = tile[r, c]
        return out

    def window(self, lat, lon):
        """CELLS x CELLS grid of CELL_M cells centred on a point, rows north to south; each
        cell is the mean of 5 x 5 samples."""
        sub = 5
        offsets = ((np.arange(CELLS * sub) + 0.5) / sub - CELLS / 2) * CELL_M
        lats = lat - offsets / METRES_PER_DEGREE
        lons = lon + offsets / (METRES_PER_DEGREE * math.cos(math.radians(lat)))
        fine = self.sample(*np.meshgrid(lats, lons, indexing="ij"))
        return fine.reshape(CELLS, sub, CELLS, sub).mean(axis=(1, 3))


def stations():
    return json.loads((ROOT / "stations.json").read_text())


def night_hours(year):
    """(evening date, UTC hours) for every night that lies inside the downloaded season."""
    day = dt.date(year, 5, 1)
    while day < dt.date(year, 9, 30):
        start = dt.datetime.combine(day, dt.time(22), UTC)
        yield day.isoformat(), [start + dt.timedelta(hours=h) for h in range(HOURS)]
        day += dt.timedelta(days=1)


def forecast(code):
    """UTC hour -> (air, dew, wind, cloud fraction, sunshine), and the elevation the values refer
    to."""
    values, elevation = {}, None
    for year in YEARS:
        data = json.loads((ROOT / "forecast" / f"{code}-{year}.json").read_text())
        elevation = data["elevation"]
        h = data["hourly"]
        columns = [h[f"{n}_previous_day1"] for n in
                   ("temperature_2m", "dew_point_2m", "wind_speed_10m", "cloud_cover")]
        sun = json.loads((ROOT / "forecast" / f"{code}-{year}-solar.json").read_text())["hourly"]
        assert sun["time"] == h["time"]
        columns.append(sun["shortwave_radiation_previous_day1"])
        for time, air, dew, wind, cloud, solar in zip(h["time"], *columns):
            if None not in (air, dew, wind, cloud, solar):
                stamp = dt.datetime.fromisoformat(time).replace(tzinfo=UTC)
                values[stamp] = (air, dew, wind, cloud / 100, solar)
    return values, elevation


def observations(code):
    """UTC start of hour -> (mean, minimum) 2 m temperature. Station time is always UTC-4."""
    values = {}
    for year in YEARS:
        path = ROOT / "ceaza" / code / f"ta-{year}.json"
        for row in json.loads(path.read_text()).get("serie", []):
            mean, low = row.get("prom"), row.get("min")
            if mean is None or low is None or (row.get("data_pc") or 0) < 80:
                continue
            # Sensor faults show up as impossible values for these valleys.
            if not -20 < low <= mean < 45:
                continue
            stamp = dt.datetime.fromisoformat(row["fecha"]) + dt.timedelta(hours=4)
            values[stamp.replace(tzinfo=UTC)] = (mean, low)
    return values


def downloaded(code):
    """Whether every temperature and forecast file of a station is already here."""
    return all((ROOT / "forecast" / f"{code}-{y}.json").exists()
               and (ROOT / "forecast" / f"{code}-{y}-solar.json").exists()
               and (ROOT / "ceaza" / code / f"ta-{y}.json").exists() for y in YEARS)


def prepare():
    dem = Dem()
    for station in stations():
        code = station["code"]
        if not downloaded(code):
            print(code, "not downloaded yet")
            continue
        fc, reference = forecast(code)
        out = NIGHTS / code
        out.mkdir(parents=True, exist_ok=True)
        grid = dem.window(station["lat"], station["lon"])
        header = struct.pack("<IIff", CELLS, CELLS, CELL_M, reference)
        (out / "terrain.bin").write_bytes(header + grid.astype("<f4").tobytes())
        lines = ["night,hour,air_c,dew_c,wind_ms,cloud,solar_w_m2"]
        written = 0
        for year in YEARS:
            for night, hours in night_hours(year):
                before = [hours[0] - dt.timedelta(hours=k) for k in range(SPIN_UP, 0, -1)]
                if all(h in fc for h in before + hours):
                    written += 1
                    lines += [f"{night},{i},{','.join(f'{v:g}' for v in fc[h])}"
                              for i, h in enumerate(before + hours, -SPIN_UP)]
        (out / "forecast.csv").write_text("\n".join(lines) + "\n")
        print(code, written, "nights")


def tpi(grid, radius_m):
    """Height of the centre cell above the mean of the cells within `radius_m`."""
    c = CELLS // 2
    y, x = np.mgrid[0:CELLS, 0:CELLS]
    near = np.hypot(x - c, y - c) * CELL_M <= radius_m
    return float(grid[c, c] - grid[near].mean())


def table():
    """One row per station, night and hour with forecast, physics, terrain and observation."""
    rows = []
    for station in stations():
        code = station["code"]
        folder = NIGHTS / code
        if not (folder / "physics.csv").exists():
            continue
        raw = (folder / "terrain.bin").read_bytes()[16:]
        grid = np.frombuffer(raw, "<f4").reshape(CELLS, CELLS)
        position = tpi(grid, 1500.0)
        fc, _ = forecast(code)
        obs = observations(code)
        physics = {}
        for line in (folder / "physics.csv").read_text().splitlines()[1:]:
            night, hour, cooling, depth, _ = line.split(",")
            physics[night, int(hour)] = (float(cooling), float(depth))
        for year in YEARS:
            for night, hours in night_hours(year):
                # A night counts only when nearly all of it was measured.
                if (night, 0) not in physics or sum(h in obs for h in hours) < HOURS - 1:
                    continue
                for i, h in enumerate(hours):
                    if h in obs:
                        air, dew, wind, cloud, _ = fc[h]
                        cooling, depth = physics[night, i]
                        rows.append((code, night, year, i, air, dew, wind, cloud, cooling, depth,
                                     position, obs[h][1]))
    names = "code night year hour air dew wind cloud cooling depth tpi obs".split()
    return {n: np.array(col) for n, col in zip(names, zip(*rows))}


def hourly(t):
    return np.eye(HOURS)[t["hour"]]


def pool(t, h0):
    return 1 - np.exp(-t["depth"] / h0)


# Each model predicts observed minus forecast temperature from these columns.
MODELS = {
    "forecast + hourly bias": lambda t, _: [hourly(t)],
    "+ terrain position": lambda t, _: [hourly(t), t["tpi"] / 100, t["cooling"],
                                         t["cooling"] * t["tpi"] / 100],
    "+ drainage physics": lambda t, h0: [hourly(t), t["cooling"], pool(t, h0),
                                          t["cooling"] * pool(t, h0)],
    "+ both": lambda t, h0: [hourly(t), t["cooling"], pool(t, h0), t["cooling"] * pool(t, h0),
                             t["tpi"] / 100, t["cooling"] * t["tpi"] / 100],
}
DEPTH_SCALES = [2.0, 5.0, 10.0, 20.0, 40.0, 80.0]


def design(t, model, h0):
    return np.column_stack(MODELS[model](t, h0))


def fit(t, model, train):
    """Least squares on the training rows; the depth scale is chosen on them too."""
    residual = t["obs"] - t["air"]
    best = None
    for h0 in DEPTH_SCALES:
        x = design(t, model, h0)
        beta = np.linalg.lstsq(x[train], residual[train], rcond=None)[0]
        error = np.mean((x[train] @ beta - residual[train]) ** 2)
        if best is None or error < best[0]:
            best = (error, h0, beta)
    return best[1], best[2]


def nights_of(t):
    """Index of the night each row belongs to, and each night's station and year."""
    keys = np.char.add(np.char.add(t["code"], "|"), t["night"])
    unique, first, index = np.unique(keys, return_index=True, return_inverse=True)
    return index, len(unique), t["code"][first], t["year"][first]


def minimum(values, index, count):
    out = np.full(count, np.inf)
    np.minimum.at(out, index, values)
    return out


def held_out(t, model):
    """Predicted temperature of every row by a fit that saw neither its station nor its winter,
    and for every night the probability of frost from the training residuals."""
    index, count, night_code, night_year = nights_of(t)
    observed = minimum(t["obs"], index, count)
    predicted = np.empty_like(t["obs"])
    odds = np.empty(count)
    for code in np.unique(t["code"]):
        for year in YEARS:
            test = (t["code"] == code) & (t["year"] == year)
            if not test.any():
                continue
            train = (t["code"] != code) & (t["year"] != year)
            if model is None:
                estimate = t["air"]
            else:
                h0, beta = fit(t, model, train)
                estimate = t["air"] + design(t, model, h0) @ beta
            predicted[test] = estimate[test]
            low = minimum(estimate, index, count)
            seen = (night_code != code) & (night_year != year)
            error = observed[seen] - low[seen]
            here = (night_code == code) & (night_year == year)
            z = (0 - low[here] - error.mean()) / error.std()
            odds[here] = [0.5 * (1 + math.erf(v / math.sqrt(2))) for v in z]
    return predicted, odds


def report(t, name, predicted, odds):
    index, count, _, _ = nights_of(t)
    observed = minimum(t["obs"], index, count)
    low = minimum(predicted, index, count)
    frost = observed < 0
    error = low - observed
    result = {
        "model": name,
        "hourly_mae_c": float(np.mean(np.abs(predicted - t["obs"]))),
        "night_min_mae_c": float(np.mean(np.abs(error))),
        "night_min_bias_c": float(np.mean(error)),
        "brier": float(np.mean((odds - frost) ** 2)),
    }
    for threshold in (0.1, 0.3, 0.5):
        warned = odds >= threshold
        result[f"warn_at_{int(threshold * 100)}"] = dict(
            hits=int((warned & frost).sum()), missed=int((~warned & frost).sum()),
            false_alarms=int((warned & ~frost).sum()))
    return result


def score():
    t = table()
    index, count, codes, years = nights_of(t)
    frost = minimum(t["obs"], index, count) < 0
    summary = {
        "stations": int(len(np.unique(codes))),
        "station_nights": int(count),
        "frost_nights": int(frost.sum()),
        "winters": {str(y): dict(nights=int((years == y).sum()),
                                 frost=int(frost[years == y].sum())) for y in YEARS},
        "models": [],
    }
    for name in [None, *MODELS]:
        predicted, odds = held_out(t, name)
        summary["models"].append(report(t, name or "raw forecast", predicted, odds))
    # What a phone forecast says: frost if its own minimum is below zero.
    low = minimum(t["air"], index, count)
    summary["forecast_below_zero"] = dict(
        hits=int(((low < 0) & frost).sum()), missed=int(((low >= 0) & frost).sum()),
        false_alarms=int(((low < 0) & ~frost).sum()))
    final = {}
    everything = np.ones(len(t["obs"]), bool)
    for name in MODELS:
        h0, beta = fit(t, name, everything)
        estimate = t["air"] + design(t, name, h0) @ beta
        error = minimum(t["obs"], index, count) - minimum(estimate, index, count)
        final[name] = dict(depth_scale_m=h0, coefficients=beta.round(4).tolist(),
                           hourly_sd_c=round(float(np.std(t["obs"] - estimate)), 3),
                           night_bias_c=round(float(error.mean()), 3),
                           night_sd_c=round(float(error.std()), 3))
    summary["fit_on_everything"] = final
    out = Path(__file__).resolve().parent.parent / "docs" / "frost-verification.json"
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(summary, indent=1) + "\n")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    {"prepare": prepare, "score": score}[sys.argv[1]]()
