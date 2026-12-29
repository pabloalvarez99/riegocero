#!/usr/bin/env python3
"""Download station series (CEAZA-Met), day-ahead forecasts (Open-Meteo) and elevation
tiles (Copernicus GLO-30) used by the frost engine. Everything is cached; rerunning only
fetches what is missing. Raw files are not committed (see DATA.md)."""

import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
CEAZA = "https://www.ceazamet.cl/ws/pop_ws.php"
FORECAST = "https://previous-runs-api.open-meteo.com/v1/forecast"
DEM = "https://copernicus-dem-30m.s3.amazonaws.com"
YEARS = [2022, 2023, 2024, 2025, 2026]
FORECAST_YEARS = [2024, 2025, 2026]
SEASON = ("05-01", "09-30")
# Limari and neighbouring Elqui/Choapa valleys, below 2000 m.
BOX = (-31.3, -29.8, -71.8, -70.4)
VARIABLES = {
    "Temperatura del Aire": "ta",
    "Humedad Relativa": "rh",
    "Velocidad de Viento": "wind",
    "Radiación Solar": "rs",
    "Temperatura de Suelo": "soil",
}


def get(url, path, pause=1.0):
    if path.exists() and path.stat().st_size:
        return path.read_bytes()
    path.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "riegocero-research"})
    for attempt in range(8):
        try:
            with urllib.request.urlopen(request, timeout=120) as response:
                body = response.read()
            break
        except OSError as error:
            busy = getattr(error, "code", None) == 429
            if attempt == 7 or (not busy and attempt >= 2):
                raise
            print(f"retry {path.name}: {error}", file=sys.stderr, flush=True)
            # A rate limit asks for patience; anything else gets a short wait.
            time.sleep((60 if busy else 10) * (attempt + 1))
    tmp = path.with_suffix(path.suffix + ".part")
    tmp.write_bytes(body)
    tmp.rename(path)
    time.sleep(pause)
    return body


def rows(body):
    for line in body.decode("utf-8", "replace").splitlines():
        if line and not line.startswith("#"):
            yield line.rstrip(",").split(",")


def ceaza(path, **params):
    query = urllib.parse.urlencode({"p_cod": "ceazamet", **params})
    return rows(get(f"{CEAZA}?{query}", ROOT / "ceaza" / path))


def stations():
    cols = ["e_cod", "e_nombre", "e_lat", "e_lon", "e_altitud", "e_ultima_lectura", "e_primera_lectura"]
    params = {f"c{i}": name for i, name in enumerate(cols)}
    found = []
    for row in ceaza("stations.csv", fn="GetListaEstaciones", **params):
        code, name, lat, lon, alt, last, first = row[:7]
        lat, lon, alt = float(lat), float(lon), float(alt)
        inside = BOX[0] <= lat <= BOX[1] and BOX[2] <= lon <= BOX[3]
        if inside and alt < 2000 and first < "2025-05" and last > "2026-09":
            found.append(dict(code=code, name=name, lat=lat, lon=lon, alt=alt, first=first))
    return found


def fetch_station(station, wanted):
    code = station["code"]
    sensors = {}
    for row in ceaza(f"{code}/sensors.csv", fn="GetListaSensores", e_cod=code):
        _, sensor, name, _, height = row[:5]
        key = VARIABLES.get(name)
        if key == "soil":
            key = f"soil{abs(float(height)):g}"
        if key and key not in sensors:
            sensors[key] = dict(code=sensor, height=float(height))
    station["sensors"] = sensors
    for key, sensor in sensors.items():
        if key not in wanted:
            continue
        for year in YEARS:
            # Only the JSON answer is complete: the CSV one stops after a day of hourly values.
            query = urllib.parse.urlencode(dict(
                p_cod="ceazamet", fn="GetSerieSensor", s_cod=sensor["code"], tipo_resp="json",
                fecha_inicio=f"{year}-{SEASON[0]}", fecha_fin=f"{year}-{SEASON[1]}"))
            try:
                get(f"{CEAZA}?{query}", ROOT / "ceaza" / code / f"{key}-{year}.json")
            except OSError as error:
                # One slow series must not stop the rest; rerunning the script retries it.
                print(f"skipped {code} {key} {year}: {error}", flush=True)


def fetch_forecast(station):
    names = ["temperature_2m", "dew_point_2m", "cloud_cover", "wind_speed_10m"]
    hourly = ",".join(f"{n}_previous_day1" for n in names)
    for year in FORECAST_YEARS:
        query = urllib.parse.urlencode(dict(
            latitude=station["lat"], longitude=station["lon"], hourly=hourly, timezone="GMT",
            start_date=f"{year}-{SEASON[0]}", end_date=f"{year}-{SEASON[1]}", wind_speed_unit="ms"))
        get(f"{FORECAST}?{query}", ROOT / "forecast" / f"{station['code']}-{year}.json", pause=2.0)


def fetch_solar(station):
    """Forecast sunshine of the day before, for the ground's heat before dusk and after dawn."""
    for year in FORECAST_YEARS:
        query = urllib.parse.urlencode(dict(
            latitude=station["lat"], longitude=station["lon"], timezone="GMT",
            hourly="shortwave_radiation_previous_day1",
            start_date=f"{year}-{SEASON[0]}", end_date=f"{year}-{SEASON[1]}"))
        get(f"{FORECAST}?{query}", ROOT / "forecast" / f"{station['code']}-{year}-solar.json",
            pause=2.0)


def fetch_dem():
    for lat in (30, 31, 32):
        for lon in (71, 72):
            name = f"Copernicus_DSM_COG_10_S{lat:02d}_00_W{lon:03d}_00_DEM"
            get(f"{DEM}/{name}/{name}.tif", ROOT / "dem" / f"S{lat:02d}W{lon:03d}.tif")


def main():
    found = stations()
    print(len(found), "stations", flush=True)
    (ROOT / "stations.json").write_text(json.dumps(found, ensure_ascii=False, indent=1))
    fetch_dem()
    # Air temperature and forecasts first: they are all the frost verification needs.
    for wanted in (["ta"], ["rh", "wind", "rs", "soil0.1", "soil0.5"]):
        for i, station in enumerate(found):
            fetch_station(station, wanted)
            if "ta" in wanted:
                fetch_forecast(station)
                fetch_solar(station)
            print(i + 1, station["code"], station["name"], wanted, flush=True)
        (ROOT / "stations.json").write_text(json.dumps(found, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
