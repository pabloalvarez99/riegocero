#!/usr/bin/env python3
"""The final test of the frost warnings, on stations nobody has looked at.

The 27 stations of `fetch_frost.py` have been seen: what was learnt from them may
correct the engine, not prove it. This script sets apart every other CEAZA-Met
station of the region and its neighbouring valleys, and judges the engine on them
once. The rule is in docs/frost-holdout.md, committed with the list of stations and
the SHA-256 of every file, before any of those files was read.

    frost_holdout.py fetch    choose the stations and download them
    frost_holdout.py seal     write the station list and the fingerprint
    frost_holdout.py add-sunshine  the forecast sunshine, added to the seal
    frost_holdout.py check    the files are still the sealed ones
    RIEGOCERO_DATA=data/holdout verify_frost.py prepare   (then station_nights)
    frost_holdout.py judge    once
"""

import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

REPO = Path(__file__).resolve().parent.parent
HOLDOUT = REPO / "data" / "holdout"
DEVELOPMENT = REPO / "data" / "eval"
DOCS = REPO / "docs"
MANIFEST = DOCS / "frost-holdout.sha256"
STATIONS = DOCS / "frost-holdout-stations.json"
# Huasco to Choapa, below 2000 m.
SOUTH, NORTH, TOP = -32.2, -28.4, 2000
# An island and a raft: no crop grows there.
AT_SEA = {"ICHAN", "BTG"}
MINIMUM_FROSTS = 30


def development_codes():
    return {s["code"] for s in json.loads((DEVELOPMENT / "stations.json").read_text())}


def choose(listing):
    seen = development_codes()
    found = []
    for row in listing:
        code, name, lat, lon, alt, last, first = row[:7]
        lat, lon, alt = float(lat), float(lon), float(alt)
        if (code not in seen and code not in AT_SEA and SOUTH <= lat <= NORTH and alt < TOP
                and first < "2025-05" and last > "2024-09-30"):
            found.append(dict(code=code, name=name, lat=lat, lon=lon, alt=alt, first=first[:10]))
    return sorted(found, key=lambda s: s["code"])


def fetch():
    import fetch_frost as ff
    import verify_frost as vf
    cols = ["e_cod", "e_nombre", "e_lat", "e_lon", "e_altitud", "e_ultima_lectura", "e_primera_lectura"]
    ff.ROOT = HOLDOUT
    found = choose(ff.ceaza("stations.csv", fn="GetListaEstaciones",
                            **{f"c{i}": c for i, c in enumerate(cols)}))
    print(len(found), "stations", flush=True)
    for i, station in enumerate(found):
        ff.fetch_station(station, ["ta"])
        ff.fetch_forecast(station)
        print(i + 1, station["code"], flush=True)
    (HOLDOUT / "stations.json").write_text(json.dumps(found, ensure_ascii=False, indent=1))
    missing = [s["code"] for s in found
               if not all((HOLDOUT / "forecast" / f"{s['code']}-{y}.json").exists()
                          and (HOLDOUT / "ceaza" / s["code"] / f"ta-{y}.json").exists()
                          for y in vf.YEARS)]
    print("incomplete:", missing)


def add_sunshine():
    """The forecast sunshine the corrected physics needs: more files, none replaced."""
    import urllib.parse

    import fetch_frost as ff
    for station in json.loads((HOLDOUT / "stations.json").read_text()):
        for year in ff.FORECAST_YEARS:
            query = urllib.parse.urlencode(dict(
                latitude=station["lat"], longitude=station["lon"], timezone="GMT",
                hourly="shortwave_radiation_previous_day1",
                start_date=f"{year}-{ff.SEASON[0]}", end_date=f"{year}-{ff.SEASON[1]}"))
            ff.get(f"{ff.FORECAST}?{query}",
                   HOLDOUT / "forecast" / f"{station['code']}-{year}-solar.json", pause=2.0)
    sealed = dict(line.split("  ")[::-1] for line in MANIFEST.read_text().splitlines())
    now = files()
    changed = [name for name, h in sealed.items() if now.get(name) != h]
    added = sorted(set(now) - set(sealed))
    if changed or not all(name.endswith("-solar.json") for name in added):
        sys.exit(f"refused: changed {changed[:3]}")
    with MANIFEST.open("a") as manifest:
        manifest.writelines(f"{now[name]}  {name}\n" for name in added)
    print(len(added), "files added to the seal")


def files():
    wanted = sorted((HOLDOUT / "forecast").glob("*.json")) + sorted(HOLDOUT.glob("ceaza/*/ta-*.json"))
    return {str(p.relative_to(HOLDOUT)): hashlib.sha256(p.read_bytes()).hexdigest() for p in wanted}


def seal():
    if MANIFEST.exists():
        sys.exit("already sealed")
    stations = json.loads((HOLDOUT / "stations.json").read_text())
    DOCS.mkdir(exist_ok=True)
    STATIONS.write_text(json.dumps(stations, ensure_ascii=False, indent=1) + "\n")
    MANIFEST.write_text("".join(f"{h}  {name}\n" for name, h in files().items()))
    print(len(stations), "stations,", len(files()), "files sealed")


def check():
    sealed = dict(line.split("  ")[::-1] for line in MANIFEST.read_text().splitlines())
    now = files()
    if now != sealed:
        sys.exit(f"not the sealed files: {sorted(set(now.items()) ^ set(sealed.items()))[:4]}")
    print(len(now), "files as sealed")


def judge():
    import numpy as np

    import frost_verdict as fv
    import verify_frost as vf

    result_file = DOCS / "frost-holdout.json"
    if result_file.exists():
        sys.exit("already judged: this test is run once")
    check()

    def table(root):
        vf.ROOT, vf.NIGHTS = root, root / "nights"
        return vf.table()

    seen, t = table(DEVELOPMENT), table(HOLDOUT)
    index, count, _, years = vf.nights_of(t)
    observed = vf.minimum(t["obs"], index, count)
    frost = observed < 0
    dates = np.empty(count, dtype=t["night"].dtype)
    dates[index] = t["night"]
    seen_index, seen_count, _, seen_years = vf.nights_of(seen)
    seen_observed = vf.minimum(seen["obs"], seen_index, seen_count)

    scores = {"common forecast": -vf.minimum(t["air"], index, count)}
    lows = {}
    for name, label in ((fv.RIVAL, "forecast + its usual error"), (fv.OURS, "ours")):
        odds, low = np.empty(count), np.empty(count)
        for year in np.unique(years):
            h0, beta = vf.fit(seen, name, seen["year"] != year)
            estimate = vf.minimum(t["air"] + vf.design(t, name, h0) @ beta, index, count)
            fitted = vf.minimum(seen["air"] + vf.design(seen, name, h0) @ beta,
                                seen_index, seen_count)
            error = (seen_observed - fitted)[seen_years != year]
            here = years == year
            z = (0 - estimate[here] - error.mean()) / error.std()
            odds[here] = [0.5 * (1 + math.erf(v / math.sqrt(2))) for v in z]
            low[here] = estimate[here]
        scores[label], lows[label] = odds, low

    # The forecast taken to the station's height by the standard lapse rate: nothing fitted.
    alt = {s["code"]: s["alt"] for s in json.loads((HOLDOUT / "stations.json").read_text())}
    reference = {code: vf.forecast(code)[1] for code in np.unique(t["code"])}
    lift = np.array([alt[c] - reference[c] for c in t["code"]])
    moved = vf.minimum(t["air"] - 0.0065 * lift, index, count)
    scores["forecast at station height"], lows["forecast at station height"] = -moved, moved

    total = int(frost.sum())
    one = np.ones(count)
    caught = {n: int(fv.hits_at(s, frost, fv.ALLOWED, one)) for n, s in scores.items()}
    rivals = ["forecast + its usual error", "forecast at station height"]
    bounds = {r: fv.interval(scores["ours"], scores[r], frost, dates, fv.ALLOWED) if total else [0, 0]
              for r in rivals}
    enough = total >= MINIMUM_FROSTS
    false_allowed = int(fv.ALLOWED * (count - total))
    engine = subprocess.run(["git", "log", "-1", "--format=%h", "--", "crates/frost"],
                            capture_output=True, text=True, cwd=REPO, check=True).stdout.strip()
    result = {
        "frost_engine_commit": engine,
        "stations": int(len(np.unique(t["code"]))),
        "station_nights": int(count),
        "frost_nights": total,
        "caught_at_5_percent_false_alarms": caught,
        "false_alarms_allowed": false_allowed,
        "difference_intervals": bounds,
        "night_min_mae_c": {n: float(np.mean(np.abs(v - observed))) for n, v in lows.items()},
        "enough_frosts_to_tell": enough,
        "warnings_allowed": bool(enough and all(caught["ours"] > caught[r] and bounds[r][0] > 0
                                               for r in rivals)),
    }
    result_file.write_text(json.dumps(result, indent=1) + "\n")
    print(json.dumps(result, indent=1))


if __name__ == "__main__":
    step = {"fetch": fetch, "seal": seal, "add-sunshine": add_sunshine, "check": check, "judge": judge}
    if len(sys.argv) != 2 or sys.argv[1] not in step:
        sys.exit(__doc__)
    step[sys.argv[1]]()
