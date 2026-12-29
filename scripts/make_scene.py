#!/usr/bin/env python3
"""Build one replay scene for the page: terrain, day-ahead forecast and the
example parcel (CONTRATO.md). Station observations are written only to the
private copy outside the repository.

    python3 -I scripts/make_scene.py TLH 2026-07-03 talhuen
"""

import datetime as dt
import json
import math
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import glo30  # noqa: E402

ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
OUT = HERE.parent / "web/public/data"
FORECAST = "https://previous-runs-api.open-meteo.com/v1/forecast"
CEAZA = "https://www.ceazamet.cl/ws/pop_ws.php"
PLACES = {"talhuen": "Talhuén, Ovalle"}
NX, NY, CELL_M = 200, 140, 60.0
# Chile's winter time. CEAZA-Met reports in this offset all year.
OFFSET_MIN = -240
TODAY = "2026-12-28"
FIELDS = ["temperature_2m", "dew_point_2m", "cloud_cover", "wind_speed_10m",
          "shortwave_radiation", "precipitation"]


def cached(name, url):
    path = ROOT / "scene-cache" / name
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "riegocero-research"})
        with urllib.request.urlopen(request, timeout=180) as response:
            body = response.read()
        part = path.with_suffix(".part")
        part.write_bytes(body)
        part.rename(path)
    return path.read_text("utf-8", "replace")


def ceaza(name, **params):
    query = urllib.parse.urlencode({"p_cod": "ceazamet", **params})
    text = cached(name, f"{CEAZA}?{query}")
    return [line.rstrip(",").split(",") for line in text.splitlines()
            if line and not line.startswith("#")]


def station(code):
    cols = ["e_cod", "e_nombre", "e_lat", "e_lon", "e_altitud"]
    params = {f"c{i}": name for i, name in enumerate(cols)}
    for row in ceaza("stations.csv", fn="GetListaEstaciones", **params):
        if row[0] == code:
            return dict(name=row[1], lat=float(row[2]), lon=float(row[3]), elev=float(row[4]))
    raise SystemExit(f"unknown station {code}")


def forecast(place, first, last):
    """Day-ahead forecast, one row per local hour: {local datetime: {field: value}}."""
    query = urllib.parse.urlencode(dict(
        latitude=place["lat"], longitude=place["lon"], timezone="GMT", wind_speed_unit="ms",
        hourly=",".join(f"{f}_previous_day1" for f in FIELDS),
        start_date=first.isoformat(), end_date=last.isoformat()))
    name = f"forecast-{place['lat']:.3f}_{place['lon']:.3f}-{first}-{last}.json"
    data = json.loads(cached(name, f"{FORECAST}?{query}"))
    hours = {}
    for i, t in enumerate(data["hourly"]["time"]):
        local = dt.datetime.fromisoformat(t) + dt.timedelta(minutes=OFFSET_MIN)
        hours[local] = {f: data["hourly"][f"{f}_previous_day1"][i] for f in FIELDS}
    return data["elevation"], hours


def stamp(local):
    sign = "-" if OFFSET_MIN < 0 else "+"
    h, m = divmod(abs(OFFSET_MIN), 60)
    return f"{local:%Y-%m-%dT%H:%M}{sign}{h:02d}:{m:02d}"


class Grid:
    """Square cells in metres around a centre; rows north to south."""

    def __init__(self, lat, lon):
        self.dlat = CELL_M / 111_320.0
        self.dlon = self.dlat / math.cos(math.radians(lat))
        self.north = lat + self.dlat * NY / 2
        self.west = lon - self.dlon * NX / 2

    def heights(self):
        # Mean of 2x2 samples per cell, about the 30 m of the source.
        offsets = np.array([0.25, 0.75])
        lat = self.north - (np.arange(NY)[:, None] + offsets).reshape(-1) * self.dlat
        lon = self.west + (np.arange(NX)[:, None] + offsets).reshape(-1) * self.dlon
        lat2, lon2 = np.meshgrid(lat, lon, indexing="ij")
        tiles = {(math.floor(a), math.floor(o))
                 for a in (lat.min(), lat.max()) for o in (lon.min(), lon.max())}
        assert len(tiles) == 1, "scene crosses a tile edge"
        (south, west), = tiles
        tile = glo30.Tile(ROOT / "dem" / f"S{-south:02d}W{-west:03d}.tif")
        fine = tile.sample(lat2, lon2)
        return fine.reshape(NY, 2, NX, 2).mean(axis=(1, 3))

    def cell(self, lat, lon):
        return int((lon - self.west) / self.dlon), int((self.north - lat) / self.dlat)

    def centre(self, col, row):
        return self.north - (row + 0.5) * self.dlat, self.west + (col + 0.5) * self.dlon


def example_parcel(z, col, row):
    """The lowest nearly flat cell within 1.5 km of the station."""
    gy, gx = np.gradient(z, CELL_M)
    yy, xx = np.mgrid[0:NY, 0:NX]
    near = np.hypot(yy - row, xx - col) * CELL_M <= 1500.0
    flat = np.hypot(gx, gy) <= 0.03
    candidates = np.where(near & flat, z, np.inf)
    r, c = np.unravel_index(np.argmin(candidates), z.shape)
    assert np.isfinite(candidates[r, c]), "no flat ground near the station"
    return int(c), int(r)


def observations(code, evening):
    sensors = {}
    names = {"Temperatura del Aire": "tair_c", "Humedad Relativa": "rh_pct",
             "Velocidad de Viento": "wind_ms"}
    for row in ceaza(f"{code}-sensors.csv", fn="GetListaSensores", e_cod=code):
        if row[2] in names:
            sensors.setdefault(names[row[2]], row[1])
    series = {}
    for key, sensor in sensors.items():
        # Only the JSON answer is complete: the CSV one stops after 24 rows.
        query = urllib.parse.urlencode(dict(
            p_cod="ceazamet", fn="GetSerieSensor", s_cod=sensor, tipo_resp="json", interv="hora",
            fecha_inicio=evening.isoformat(),
            fecha_fin=(evening + dt.timedelta(days=1)).isoformat()))
        body = cached(f"{code}-{key}-{evening}.json", f"{CEAZA}?{query}")
        for row in json.loads(body)["serie"]:
            when = dt.datetime.fromisoformat(row["fecha"])
            series.setdefault(when, {})[key] = round(float(row["prom"]), 2)
            if key == "tair_c":
                # Frost here is often a short dip that the hourly mean hides.
                series[when]["tair_min_c"] = round(float(row["min"]), 2)
    start = dt.datetime.combine(evening, dt.time(18))
    return [{"t": stamp(t), "tair_c": v.get("tair_c"),
             "tair_min_c": v.get("tair_min_c"), "rh_pct": v.get("rh_pct"),
             "wind_ms": v.get("wind_ms"), "tsoil_c": None}
            for t, v in sorted(series.items()) if start <= t <= start + dt.timedelta(hours=15)]


def main(code, night, slug):
    evening = dt.date.fromisoformat(night)
    st = station(code)
    grid = Grid(st["lat"], st["lon"])
    z = grid.heights()
    st_col, st_row = grid.cell(st["lat"], st["lon"])
    col, row = example_parcel(z, st_col, st_row)
    lat, lon = grid.centre(col, row)
    parcel = dict(lat=lat, lon=lon)
    # The forecast is asked for the station, so it can be scored there.
    model_elev, hours = forecast(st, evening - dt.timedelta(days=3), evening + dt.timedelta(days=1))

    start = dt.datetime.combine(evening, dt.time(18))
    night_hours = [start + dt.timedelta(hours=i) for i in range(16)]
    series = [hours[t] for t in night_hours]
    assert all(v is not None for h in series for v in h.values()), "forecast has gaps"

    day = [hours[dt.datetime.combine(evening, dt.time(h))] for h in range(24)]
    temps = [h["temperature_2m"] for h in day]
    before = [t for t in hours if evening - dt.timedelta(days=2) <= t.date() <= evening]
    rain = sum(hours[t]["precipitation"] for t in before)

    scene = {
        "id": f"{slug}-{night}",
        # The place, not the station: its name and position are not published.
        "name": PLACES.get(slug, slug),
        "night": night,
        "utc_offset_min": OFFSET_MIN,
        "selection_note": "One night, picked because it is a hard case. How often the method is "
                          "right is measured over all nights, not on this one.",
        "grid": {"nx": NX, "ny": NY, "cell_m": CELL_M, "lat_north": round(grid.north, 6),
                 "lon_west": round(grid.west, 6), "epsg": 4326},
        "parcel": {"lat": round(parcel["lat"], 5), "lon": round(parcel["lon"], 5),
                   "col": col, "row": row,
                   "note": "Example parcel near Talhuén. Not a real farm."},
        "obs": [],
        "forecast": {
            "source": "Open-Meteo, forecast made the day before",
            "issued": (evening - dt.timedelta(days=1)).isoformat(),
            "url": "https://open-meteo.com/",
            "tmin_c": min(h["temperature_2m"] for h in series),
            "model_elev_m": model_elev,
            "hourly": [{"t": stamp(t), "tair_c": h["temperature_2m"], "tdew_c": h["dew_point_2m"],
                        "wind_ms": h["wind_speed_10m"],
                        "cloud_frac": round(h["cloud_cover"] / 100, 2)}
                       for t, h in zip(night_hours, series)],
        },
        "day": {
            "latitude_deg": round(parcel["lat"], 4),
            "elevation_m": round(float(z[row, col])),
            "day_of_year": evening.timetuple().tm_yday,
            "tmin_c": min(temps),
            "tmax_c": max(temps),
            "dew_c": round(sum(h["dew_point_2m"] for h in day) / 24, 1),
            "rh_max": None,
            "rh_min": None,
            "wind_ms": round(sum(h["wind_speed_10m"] for h in day) / 24, 2),
            "wind_height_m": 10.0,
            "solar_mj_m2": round(sum(h["shortwave_radiation"] for h in day) * 3600 / 1e6, 2),
        },
        "irrigation": {
            "crop": "citrus", "stage": "late", "system": "drip", "litres_per_hour": 4.0,
            "emitter_spacing_m": 0.75, "line_spacing_m": 2.5, "soil": None,
            "days_since_irrigation": 3, "rain_mm": round(rain, 1),
            "note": "Example: mandarins on drip, two lines per 5 m row, irrigated 3 days ago.",
        },
        "sources": [
            {"what": "terrain", "name": "Copernicus DEM GLO-30",
             "url": "https://registry.opendata.aws/copernicus-dem/",
             "licence": "Copernicus DEM licence: © DLR e.V. 2010-2014 and © Airbus Defence and "
                        "Space GmbH 2014-2018, provided under COPERNICUS by the European Union "
                        "and ESA", "fetched": TODAY},
            {"what": "forecast", "name": "Open-Meteo", "url": "https://open-meteo.com/",
             "licence": "CC BY 4.0", "fetched": TODAY},
            {"what": "stations", "name": "CEAZA-Met", "url": "https://www.ceazamet.cl",
             "licence": "No data licence published; readings not included", "fetched": TODAY},
        ],
    }

    station_cell = {"name": st["name"], "lat": st["lat"], "lon": st["lon"], "col": st_col,
                    "row": st_row, "elev_m": st["elev"], "url": "https://www.ceazamet.cl"}
    heights = np.round(z).astype("<i2")
    private = ROOT / "scene-private" / slug
    for folder, content in ((OUT / slug, scene),
                            (private, {**scene, "station": station_cell, "obs": observations(code, evening)})):
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "scene.json").write_text(json.dumps(content, ensure_ascii=False, indent=1) + "\n")
        (folder / "dem.bin").write_bytes(heights.tobytes())
    print(f"station cell {st_col},{st_row} dem {z[st_row, st_col]:.0f} m (listed {st['elev']:.0f})")
    print(f"parcel cell {col},{row} height {z[row, col]:.0f} m; terrain {z.min():.0f}..{z.max():.0f} m")
    print("forecast night min", scene["forecast"]["tmin_c"], "day", scene["day"])


if __name__ == "__main__":
    main(*sys.argv[1:4])
