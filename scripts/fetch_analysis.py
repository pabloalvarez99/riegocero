#!/usr/bin/env python3
"""What the page sees of the days gone: the weather model's own account of them, at the
stations of `fetch_daily.py`, with the same daily fields the page asks for. From the
Open-Meteo historical forecast API (CC BY 4.0). Cached."""

import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
STATIONS = ["TLH", "PICHA", "RPL", "INIA305", "INIA319", "INIA66"]
DAILY = ("temperature_2m_min,temperature_2m_max,dew_point_2m_mean,wind_speed_10m_mean,"
         "shortwave_radiation_sum,precipitation_sum")


def main():
    places = {}
    for line in (ROOT / "ceaza/stations.csv").read_text().splitlines():
        row = line.split(",")
        if row[0] in STATIONS:
            places[row[0]] = (row[2], row[3])
    for code in STATIONS:
        path = ROOT / "analysis" / f"{code}.json"
        if path.exists():
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        query = urllib.parse.urlencode(dict(
            latitude=places[code][0], longitude=places[code][1], timezone="America/Santiago",
            wind_speed_unit="ms", start_date="2024-08-01", end_date="2026-04-30", daily=DAILY))
        request = urllib.request.Request(f"{URL}?{query}", headers={"User-Agent": "riegocero-research"})
        with urllib.request.urlopen(request, timeout=600) as response:
            body = response.read()
        part = path.with_suffix(".part")
        part.write_bytes(body)
        part.rename(path)
        print(code, len(body), flush=True)
        time.sleep(10.0)


if __name__ == "__main__":
    main()
