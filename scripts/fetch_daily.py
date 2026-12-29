#!/usr/bin/env python3
"""Download daily station values from CEAZA-Met for a few Limari stations, used to
measure `water` against them. Cached; raw files are not committed (see DATA.md)."""

import json
import os
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(os.environ.get("RIEGOCERO_DATA", Path(__file__).resolve().parent.parent / "data"))
URL = "https://www.ceazamet.cl/ws/pop_ws.php"
STATIONS = ["TLH", "PICHA", "RPL", "INIA305", "INIA319", "INIA66"]
NAMES = {
    "Temperatura del Aire": "ta",
    "Humedad Relativa": "rh",
    "Velocidad de Viento": "wind",
    "Radiación Solar": "rs",
}
FIRST, LAST = "2022-01-01", "2026-12-27"


def fetch(path, **params):
    path = ROOT / "daily" / path
    if not (path.exists() and path.stat().st_size):
        path.parent.mkdir(parents=True, exist_ok=True)
        query = urllib.parse.urlencode({"p_cod": "ceazamet", **params})
        request = urllib.request.Request(f"{URL}?{query}", headers={"User-Agent": "riegocero-research"})
        with urllib.request.urlopen(request, timeout=300) as response:
            body = response.read()
        part = path.with_suffix(".part")
        part.write_bytes(body)
        part.rename(path)
        time.sleep(1.0)
    return path.read_text("utf-8", "replace")


def main():
    for code in STATIONS:
        listing = fetch(f"{code}/sensors.csv", fn="GetListaSensores", e_cod=code)
        sensors = {}
        for line in listing.splitlines():
            if not line or line.startswith("#"):
                continue
            _, sensor, name, _, height = line.split(",")[:5]
            key = "et0" if sensor.endswith("set0") else NAMES.get(name)
            if key and key not in sensors:
                sensors[key] = (sensor, float(height))
        columns = ["date,variable,min,mean,max,coverage,height_m"]
        for key, (sensor, height) in sensors.items():
            # Only the JSON answer is complete: the CSV one stops after 24 rows.
            body = fetch(f"{code}/{key}.json", fn="GetSerieSensor", s_cod=sensor, interv="dia",
                         tipo_resp="json", fecha_inicio=FIRST, fecha_fin=LAST)
            for row in json.loads(body)["serie"]:
                columns.append(f"{row['fecha'][:10]},{key},{row['min']},{row['prom']},"
                               f"{row['max']},{row['data_pc']},{height}")
        (ROOT / "daily" / f"{code}.csv").write_text("\n".join(columns) + "\n")
        print(code, sorted(sensors), len(columns) - 1, flush=True)


if __name__ == "__main__":
    main()
