#!/usr/bin/env python3
"""Daily values of the forecast made one day before, at the stations of
`fetch_daily.py`, from the Open-Meteo previous runs API (CC BY 4.0). Cached."""

import datetime as dt
import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
URL = "https://previous-runs-api.open-meteo.com/v1/forecast"
STATIONS = ["TLH", "PICHA", "RPL", "INIA305", "INIA319", "INIA66"]
FIELDS = ["temperature_2m", "dew_point_2m", "wind_speed_10m", "shortwave_radiation"]
YEARS = [("2024-01-01", "2024-12-31"), ("2025-01-01", "2025-12-31"), ("2026-01-01", "2026-12-27")]
OFFSET = dt.timedelta(hours=-4)


def fetch(code, place, first, last):
    path = ROOT / "forecast-daily" / f"{code}-{first[:4]}.json"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        query = urllib.parse.urlencode(dict(
            latitude=place[0], longitude=place[1], timezone="GMT", wind_speed_unit="ms",
            start_date=first, end_date=last,
            hourly=",".join(f"{f}_previous_day1" for f in FIELDS)))
        request = urllib.request.Request(f"{URL}?{query}", headers={"User-Agent": "riegocero-research"})
        for attempt in range(4):
            try:
                with urllib.request.urlopen(request, timeout=600) as response:
                    body = response.read()
                break
            except OSError:
                if attempt == 3:
                    raise
                time.sleep(60)
        part = path.with_suffix(".part")
        part.write_bytes(body)
        part.rename(path)
        time.sleep(10.0)
    return json.loads(path.read_text())["hourly"]


def main():
    places = {}
    for line in (ROOT / "ceaza/stations.csv").read_text().splitlines():
        row = line.split(",")
        if row[0] in STATIONS:
            places[row[0]] = (row[2], row[3])
    for code in STATIONS:
        days = {}
        for first, last in YEARS:
            hourly = fetch(code, places[code], first, last)
            for i, t in enumerate(hourly["time"]):
                values = [hourly[f"{f}_previous_day1"][i] for f in FIELDS]
                if None not in values:
                    local = dt.datetime.fromisoformat(t) + OFFSET
                    days.setdefault(local.date(), []).append(values)
        lines = ["date,tmin,tmax,dew,wind10,solar_mj"]
        for day, hours in sorted(days.items()):
            if len(hours) == 24:
                t, dew, wind, sun = zip(*hours)
                lines.append(f"{day},{min(t)},{max(t)},{sum(dew) / 24:.2f},{sum(wind) / 24:.3f},"
                             f"{sum(sun) * 0.0036:.3f}")
        (ROOT / "forecast-daily" / f"{code}.csv").write_text("\n".join(lines) + "\n")
        print(code, len(lines) - 1, flush=True)


if __name__ == "__main__":
    main()
