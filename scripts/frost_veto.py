#!/usr/bin/env python3
"""Can a simple veto cut frost false alarms without losing a frost we warn today?

THE RULE, committed before the first run.

Today's warning: the night physics plus the `+ both` fit, warned at the probability that gives
false alarms on 5 % of the frost-free nights of the tuning set. A veto may only remove warnings.

Data: tuning is winters 2024 and 2025 of the 27 development stations, each winter predicted from
the other, never from the station itself. Measuring is winter 2026, predicted from 2024 and 2025,
on two sets reported apart: the 15 stations of the sealed test (station and winter new to the
veto) and the 27 development stations (winter new to the veto). The sealed test has been run and
published; its stations are reused here and are no longer unseen.

Candidates, one variable each, all known the evening before; the night is vetoed when the value is
above the threshold:
  dew      lowest forecast dew point of the night                        margin 1.0 C
  cloud    mean forecast cloud cover                                     margin 0.10
  wind     mean forecast 10 m wind                                       margin 0.5 m/s
  tmin     lowest forecast air temperature                               margin 1.0 C
  height   terrain position: height above the mean within 1.5 km         margin 10 m
  history  forecast minimum plus that station's own mean error on the
           minimum in the training winters (needs a station there)       margin 1.0 C
Threshold: the highest value among the frost nights today's warning catches in the tuning set,
plus the margin.

Only the candidate that removes most false alarms in tuning is judged. It is ADOPTED only if, in
both measuring sets, it loses no frost night that today's warning catches, and over both together
it removes at least 15 % of the false alarms. Otherwise it is DISCARDED and nothing changes. The
other candidates are printed for information and cannot be adopted on this run.

    RIEGOCERO_DATA=data frost_veto.py        (reads data/ and data/holdout/, writes JSON to stdout)
    frost_veto.py --selftest
"""

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verify_frost as vf  # noqa: E402

MARGINS = {"dew": 1.0, "cloud": 0.10, "wind": 0.5, "tmin": 1.0, "height": 10.0, "history": 1.0}
ALLOWED = 0.05
LEAST_REMOVED = 0.15
TUNING = [2024, 2025]
MEASURING = 2026


def load(root):
    vf.ROOT, vf.NIGHTS = root, root / "nights"
    return vf.table()


def per_night(t):
    """One entry per station night: code, year, observed and forecast minimum, veto values."""
    index, count, code, year = vf.nights_of(t)
    size = np.bincount(index, minlength=count)
    mean = lambda v: np.bincount(index, weights=v, minlength=count) / size
    return {
        "code": code,
        "year": year,
        "obs": vf.minimum(t["obs"], index, count),
        "tmin": vf.minimum(t["air"], index, count),
        "dew": vf.minimum(t["dew"], index, count),
        "cloud": mean(t["cloud"]),
        "wind": mean(t["wind"]),
        "height": mean(t["tpi"]),
    }


def predict(dev, target, years, train_years):
    """Frost probability and history value for the target's nights of `years`."""
    index, count, code, year = vf.nights_of(target)
    nights = per_night(target)
    d_index, d_count, d_code, d_year = vf.nights_of(dev)
    d_nights = per_night(dev)
    odds = np.full(count, np.nan)
    history = np.full(count, np.nan)
    for c in np.unique(code):
        for y in years:
            here = (code == c) & (year == y)
            if not here.any():
                continue
            used = [v for v in train_years if v != y]
            train = (dev["code"] != c) & np.isin(dev["year"], used)
            h0, beta = vf.fit(dev, "+ both", train)
            low = vf.minimum(dev["air"] + vf.design(dev, "+ both", h0) @ beta, d_index, d_count)
            seen = (d_code != c) & np.isin(d_year, used)
            error = d_nights["obs"][seen] - low[seen]
            estimate = target["air"] + vf.design(target, "+ both", h0) @ beta
            z = (0 - vf.minimum(estimate, index, count)[here] - error.mean()) / error.std()
            odds[here] = [0.5 * (1 + math.erf(v / math.sqrt(2))) for v in z]
            own = (code == c) & np.isin(year, used)
            if own.any():
                history[here] = nights["tmin"][here] + np.mean(nights["obs"][own] - nights["tmin"][own])
    keep = np.isin(year, years)
    out = {k: v[keep] for k, v in nights.items()}
    out["odds"], out["history"] = odds[keep], history[keep]
    return out


def warning_level(odds, frost, rate):
    """Lowest probability to warn at with false alarms on at most `rate` of frost-free nights."""
    free = np.sort(odds[~frost])[::-1]
    allowed = int(rate * len(free))
    return float(np.nextafter(free[allowed], np.inf))


def judge(nights, level, name, threshold):
    frost = nights["obs"] < 0
    warned = nights["odds"] >= level
    # A missing value compares as false: it never vetoes.
    vetoed = warned & (nights[name] > threshold)
    false = int((warned & ~frost).sum())
    return {
        "nights": len(frost),
        "frost_nights": int(frost.sum()),
        "caught_today": int((warned & frost).sum()),
        "false_alarms_today": false,
        "frosts_lost": int((vetoed & frost).sum()),
        "false_alarms_removed": int((vetoed & ~frost).sum()),
    }


def selftest():
    odds = np.array([0.9, 0.8, 0.7, 0.6, 0.5, 0.4])
    frost = np.array([True, False, True, False, False, False])
    level = warning_level(odds, frost, 0.25)
    assert (odds >= level).sum() == 3
    nights = {"obs": np.where(frost, -1.0, 1.0), "odds": odds,
              "dew": np.array([-5.0, 3.0, -4.0, 9.0, 0, 0]), "history": np.full(6, np.nan)}
    assert judge(nights, level, "dew", 2.0) == {
        "nights": 6, "frost_nights": 2, "caught_today": 2, "false_alarms_today": 1,
        "frosts_lost": 0, "false_alarms_removed": 1}
    assert judge(nights, level, "history", -100.0)["false_alarms_removed"] == 0
    print("selftest ok")


def main():
    root = vf.ROOT
    dev = load(root)
    sealed = load(root / "holdout")
    tuning = predict(dev, dev, TUNING, TUNING)
    frost = tuning["obs"] < 0
    level = warning_level(tuning["odds"], frost, ALLOWED)
    caught = (tuning["odds"] >= level) & frost
    measuring = {
        "sealed stations, 2026": predict(dev, sealed, [MEASURING], TUNING),
        "development stations, 2026": predict(dev, dev, [MEASURING], TUNING),
    }
    candidates = {}
    for name, margin in MARGINS.items():
        values = tuning[name][caught]
        threshold = float(np.nanmax(values) + margin)
        candidates[name] = {
            "threshold": threshold,
            "tuning": judge(tuning, level, name, threshold),
            **{k: judge(v, level, name, threshold) for k, v in measuring.items()},
        }
    chosen = max(candidates, key=lambda n: candidates[n]["tuning"]["false_alarms_removed"])
    sets = [candidates[chosen][k] for k in measuring]
    removed = sum(s["false_alarms_removed"] for s in sets) / sum(s["false_alarms_today"] for s in sets)
    adopted = all(s["frosts_lost"] == 0 for s in sets) and removed >= LEAST_REMOVED
    print(json.dumps({"warning_level": level, "chosen": chosen,
                      "share_of_false_alarms_removed": removed, "adopted": bool(adopted),
                      "candidates": candidates}, indent=1))


if __name__ == "__main__":
    selftest() if sys.argv[1:] == ["--selftest"] else main()
