#!/usr/bin/env python3
"""The frost test nobody has looked at. The rule is this file; see docs/frost-final-test.md.

  final_test.py seal              download the twelve stations and print their fingerprints
  final_test.py prepare           cut their elevation windows and forecasts (no observations read)
  final_test.py open "reason"     read their observations and judge; refuses a second time

Run `station_nights` over $RIEGOCERO_DATA/sealed/nights between `prepare` and `open`.
"""

import datetime as dt
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fetch_frost  # noqa: E402
import frost_verdict as fv  # noqa: E402
import verify_frost as vf  # noqa: E402

# Valleys none of whose stations were downloaded before the rule was written.
STATIONS = ["TIL", "MARPCH", "CACH", "5", "CHILL", "CAN", "INILLA", "MIN", "CHHT",
            "INIA220", "INIA221", "INIA65"]
OURS, USUAL = "+ both", "forecast + hourly bias"
RATE = 0.05
LAPSE_K_PER_M = 0.0065
MIN_FROSTS = 30
DEVELOPMENT = vf.ROOT
SEALED = vf.ROOT / "sealed"
REPO = Path(__file__).resolve().parent.parent
HASHES = REPO / "docs" / "frost-final-test.sha256"
LOG = REPO / "docs" / "frost-final-test-opened.md"


def listed():
    """Position and height of the sealed stations, from the station list."""
    path = DEVELOPMENT / "ceaza" / "stations.csv"
    found = {}
    for row in fetch_frost.rows(path.read_bytes()):
        code, name, lat, lon, alt = row[:5]
        if code in STATIONS:
            found[code] = dict(code=code, name=name, lat=float(lat), lon=float(lon), alt=float(alt))
    return [found[c] for c in STATIONS]


def sealed_files():
    names = []
    for code in STATIONS:
        names += sorted((SEALED / "ceaza" / code).glob("ta-*.json"))
        names += sorted((SEALED / "forecast").glob(f"{code}-20??.json"))
        names += sorted((SEALED / "forecast").glob(f"{code}-20??-solar.json"))
    return names


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def seal():
    fetch_frost.ROOT = DEVELOPMENT
    for lat in (29, 30, 31, 32, 33):
        for lon in (71, 72):
            name = f"Copernicus_DSM_COG_10_S{lat:02d}_00_W{lon:03d}_00_DEM"
            fetch_frost.get(f"{fetch_frost.DEM}/{name}/{name}.tif",
                            DEVELOPMENT / "dem" / f"S{lat:02d}W{lon:03d}.tif")
    stations = listed()
    fetch_frost.ROOT = SEALED
    for station in stations:
        fetch_frost.fetch_station(station, ["ta"])
        fetch_frost.fetch_forecast(station)
        fetch_frost.fetch_solar(station)
        print(station["code"], flush=True)
    (SEALED / "stations.json").write_text(json.dumps(stations, ensure_ascii=False, indent=1))
    lines = [f"{digest(p)}  {p.relative_to(SEALED)}" for p in sealed_files()]
    HASHES.write_text("\n".join(lines) + "\n")
    print(len(lines), "files fingerprinted in", HASHES)


def check_fingerprints():
    want = dict(reversed(line.split("  ", 1)) for line in HASHES.read_text().splitlines())
    have = {str(p.relative_to(SEALED)): digest(p) for p in sealed_files()}
    if want != have:
        sys.exit("the sealed data differ from the fingerprints in git: the test is void")


def prepare():
    check_fingerprints()
    vf.ROOT, vf.NIGHTS = SEALED, SEALED / "nights"
    (SEALED / "dem").exists() or (SEALED / "dem").symlink_to(DEVELOPMENT / "dem")
    vf.prepare()


def judge(reason):
    if LOG.exists():
        sys.exit(f"already opened once: {LOG}")
    check_fingerprints()
    status = subprocess.run(["git", "status", "--porcelain", "--untracked-files=no"], cwd=REPO,
                            capture_output=True, text=True).stdout.strip()
    if status:
        sys.exit("commit everything first: the result must belong to one commit")
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True,
                            text=True).stdout.strip()
    train = vf.table()
    vf.ROOT, vf.NIGHTS = SEALED, SEALED / "nights"
    test = vf.table()
    index, count, codes, years = vf.nights_of(test)
    observed = vf.minimum(test["obs"], index, count)
    frost = observed < 0
    total = int(frost.sum())
    dates = np.empty(count, dtype=test["night"].dtype)
    dates[index] = test["night"]
    stations = {s["code"]: s for s in vf.stations()}
    rise = {c: stations[c]["alt"] - vf.forecast(c)[1] for c in stations}

    lows, scores, fixed = {}, {}, {}
    moved = vf.minimum(test["air"] - LAPSE_K_PER_M * np.array([rise[c] for c in test["code"]]),
                       index, count)
    lows["forecast moved to station height"], scores["forecast moved to station height"] = moved, -moved
    tr_index, tr_count, _, tr_years = vf.nights_of(train)
    tr_observed = vf.minimum(train["obs"], tr_index, tr_count)
    for name in (USUAL, OURS):
        low, odds = np.empty(count), np.empty(count)
        seen_odds, seen_frost = [], []
        for year in vf.YEARS:
            # Fitted on the development stations, other winters only.
            use = train["year"] != year
            h0, beta = vf.fit(train, name, use)
            estimate = vf.minimum(train["air"] + vf.design(train, name, h0) @ beta,
                                  tr_index, tr_count)
            error = tr_observed - estimate
            other = tr_years != year
            mean, sd = error[other].mean(), error[other].std()
            normal = np.vectorize(lambda z: 0.5 * (1 + math.erf(z / math.sqrt(2))))
            here = years == year
            predicted = vf.minimum(test["air"] + vf.design(test, name, h0) @ beta, index, count)
            low[here] = predicted[here]
            odds[here] = normal((0 - predicted[here] - mean) / sd)
            seen_odds.append(normal((0 - estimate[other] - mean) / sd))
            seen_frost.append(tr_observed[other] < 0)
        lows[name], scores[name] = low, odds
        # The threshold a farmer would get: 5 % false alarms on the development nights.
        seen_odds, seen_frost = np.concatenate(seen_odds), np.concatenate(seen_frost)
        fixed[name] = float(np.quantile(seen_odds[~seen_frost], 1 - RATE))

    one = np.ones(count)
    caught = {n: int(fv.hits_at(scores[n], frost, RATE, one)) for n in scores}
    intervals = {n: fv.interval(scores[OURS], scores[n], frost, dates, RATE)
                 for n in scores if n != OURS}
    if total < MIN_FROSTS:
        verdict = "inconclusive: too few frost nights"
    elif all(low > 0 for low, _ in intervals.values()):
        verdict = "passes"
    else:
        verdict = "does not pass"

    lines = [f"# Final frost test: {verdict}", "",
             f"Opened {dt.datetime.now(dt.UTC):%Y-%m-%d %H:%M} UTC at commit `{commit}`. Reason: {reason}",
             "", f"{len(np.unique(codes))} stations, {count} nights, {total} with frost.", "",
             "| Method | Error of the night minimum, K | Frosts caught, 5 % false alarms |",
             "|---|---|---|"]
    lines += [f"| {n} | {np.abs(lows[n] - observed).mean():.2f} | {caught[n]} of {total} |"
              for n in scores]
    lines += ["", "95 % interval of ours minus each rival, share of frosts caught:"]
    lines += [f"- {n}: {100 * low:+.0f} to {100 * high:+.0f} points"
              for n, (low, high) in intervals.items()]
    lines += ["", "With the warning threshold fixed beforehand on the development stations:"]
    for name, threshold in fixed.items():
        warned = scores[name] >= threshold
        lines.append(f"- {name}: caught {int((warned & frost).sum())} of {total}, "
                     f"{int((warned & ~frost).sum())} false alarms")
    LOG.write_text("\n".join(lines) + "\n")
    print(LOG.read_text())


if __name__ == "__main__":
    command = sys.argv[1]
    if command == "seal":
        seal()
    elif command == "prepare":
        prepare()
    elif command == "open" and len(sys.argv) == 3:
        judge(sys.argv[2])
    else:
        sys.exit(__doc__)
