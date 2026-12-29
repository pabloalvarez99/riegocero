#!/usr/bin/env python3
"""Our frost calculation against the simplest thing: the forecast minimum moved to the station's
height with the standard lapse rate. No fitted number on the simple side.

Same station nights, false-alarm rates and bootstrap as `frost_verdict.py`.

    compare_simple_frost.py      (after verify_frost.py prepare and station_nights)
"""

import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import frost_verdict as fv  # noqa: E402
import verify_frost as vf  # noqa: E402

LAPSE_K_PER_M = 0.0065  # ICAO standard atmosphere
RATE = fv.ALLOWED

t = vf.table()
index, count, codes, years = vf.nights_of(t)
observed = vf.minimum(t["obs"], index, count)
frost = observed < 0
dates = np.empty(count, dtype=t["night"].dtype)
dates[index] = t["night"]

# How far each station is above the height the forecast refers to.
rise = {}
for s in vf.stations():
    _, reference = vf.forecast(s["code"])
    rise[s["code"]] = s["alt"] - reference
lift = np.array([rise[c] for c in t["code"]])

simple = vf.minimum(t["air"] - LAPSE_K_PER_M * lift, index, count)
predicted, odds = vf.held_out(t, fv.OURS)
ours = vf.minimum(predicted, index, count)
usual_t, usual_odds = vf.held_out(t, fv.RIVAL)
usual = vf.minimum(usual_t, index, count)

methods = {
    "forecast moved to station height": (simple, -simple),
    "forecast + its usual error by hour": (usual, usual_odds),
    "ours (terrain + drainage physics, fitted)": (ours, odds),
}
one = np.ones(count)
total = int(frost.sum())
print("**Superseded for the warnings.** These are the stations used to build the engine. In the final test on stations nobody had looked at ([frost-holdout.md](frost-holdout.md)), about 7 warnings in 10, not 7 in 8, were followed by no frost.\n")
print(f"{len(np.unique(codes))} stations, {count} nights, {total} with frost; station minus forecast "
      f"height: median {np.median(list(rise.values())):+.0f} m, extremes {min(rise.values()):+.0f} to {max(rise.values()):+.0f} m\n")
print("| Method | Error of the night minimum, K | Bias, K | Frosts caught, 5 % false alarms | Warnings that come true | Below zero: caught / false |")
print("|---|---|---|---|---|---|")
for name, (low, score) in methods.items():
    error = low - observed
    caught = int(fv.hits_at(score, frost, RATE, one))
    allowed = int(RATE * (count - total))
    print(f"| {name} | {np.abs(error).mean():.2f} | {error.mean():+.2f} | {caught} of {total} | {100 * caught / (caught + allowed):.0f} % "
          f"| {int(((low < 0) & frost).sum())} / {int(((low < 0) & ~frost).sum())} |")
for name, (_, score) in list(methods.items())[:2]:
    low, high = fv.interval(odds, score, frost, dates, RATE)
    print(f"\nours minus «{name}», share of frosts caught: 95 % interval {100 * low:+.0f} to {100 * high:+.0f} points")
