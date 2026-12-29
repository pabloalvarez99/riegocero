#!/usr/bin/env python3
"""Does our frost calculation beat the common forecast? Independent verdict.

Uses the station nights and the leave-station-and-winter-out fits of `verify_frost.py`
(owned by `frost`), and judges them with a rule written before any result was seen:

THE RULE. Our method is `+ both` (terrain position and drainage physics), named in
advance so that the best of several is not picked afterwards. The simple rival is the
same forecast corrected only by its average error for each hour of the night. Each is
allowed the same false alarms: 5% of the nights without frost. Frost warnings may be
switched on only if ours catches more frost nights than the rival and the whole 95%
interval of the difference is above zero. The interval resamples evening dates, because
stations share the weather of a night.

Frost is a station night whose 2 m temperature went below 0 C (hourly minimum).

    verify_frost.py prepare && station_nights ... && frost_verdict.py
    frost_verdict.py --selftest
"""

import json
import subprocess
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import verify_frost as vf  # noqa: E402

OURS = "+ both"
RIVAL = "forecast + hourly bias"
PHONE = "common forecast"
ALLOWED = 0.05
RATES = [0.01, 0.02, 0.05, 0.10, 0.20]
RESAMPLES = 2000
DOCS = Path(__file__).resolve().parent.parent / "docs"


def hits_at(score, frost, rate, weight):
    """Frost nights caught when warning on the highest scores, with false alarms on at most
    `rate` of the other nights. Ties are warned together or not at all."""
    order = np.argsort(-score, kind="stable")
    score, frost, weight = score[order], frost[order], weight[order]
    false = np.cumsum(np.where(frost, 0, weight))
    caught = np.cumsum(np.where(frost, weight, 0))
    last_of_tie = np.append(score[1:] != score[:-1], True)
    allowed = last_of_tie & (false <= rate * false[-1])
    return float(caught[allowed][-1]) if allowed.any() else 0.0


def interval(a, b, frost, dates, rate):
    """95% interval of the difference in the share of frost nights caught, a minus b."""
    random = np.random.default_rng(1)
    unique, index = np.unique(dates, return_inverse=True)
    out = []
    for _ in range(RESAMPLES):
        times = np.bincount(random.integers(len(unique), size=len(unique)), minlength=len(unique))
        weight = times[index].astype(float)
        total = weight[frost].sum()
        if total:
            out.append((hits_at(a, frost, rate, weight) - hits_at(b, frost, rate, weight)) / total)
    return [float(q) for q in np.percentile(out, [2.5, 97.5])]


def selftest():
    frost = np.array([True, True, False, False, False, False])
    one = np.ones(6)
    perfect = np.array([9.0, 8.0, 1, 2, 3, 4])
    useless = np.array([1.0, 2.0, 9, 8, 7, 6])
    assert hits_at(perfect, frost, 0.0, one) == 2
    assert hits_at(useless, frost, 0.0, one) == 0
    assert hits_at(useless, frost, 1.0, one) == 2
    # A tie that needs more false alarms than allowed is not split.
    assert hits_at(np.zeros(6), frost, 0.5, one) == 0
    dates = np.arange(6)
    low, high = interval(perfect, useless, frost, dates, 0.25)
    assert low > 0.99 and high <= 1.0
    assert interval(perfect, perfect, frost, dates, 0.25) == [0.0, 0.0]
    print("selftest ok")


def pct(x):
    return f"{100 * x:.0f}%"


def main():
    t = vf.table()
    index, count, codes, years = vf.nights_of(t)
    observed = vf.minimum(t["obs"], index, count)
    frost = observed < 0
    dates = np.empty(count, dtype=t["night"].dtype)
    dates[index] = t["night"]

    scores, lows = {}, {}
    raw_low = vf.minimum(t["air"], index, count)
    scores[PHONE], lows[PHONE] = -raw_low, raw_low
    for name, label in ((RIVAL, "forecast + its usual error"), (OURS, "ours")):
        predicted, odds = vf.held_out(t, name)
        scores[label], lows[label] = odds, vf.minimum(predicted, index, count)
    names = list(scores)

    total = int(frost.sum())
    one = np.ones(count)
    at_rate = {n: {str(r): int(hits_at(scores[n], frost, r, one)) for r in RATES} for n in names}
    rival = "forecast + its usual error"
    difference = (at_rate["ours"][str(ALLOWED)] - at_rate[rival][str(ALLOWED)]) / total
    bounds = interval(scores["ours"], scores[rival], frost, dates, ALLOWED)
    phone_warns = raw_low < 0
    warned = at_rate["ours"][str(ALLOWED)] + int(ALLOWED * (count - total))
    false_share = int(ALLOWED * (count - total)) / warned
    commit = subprocess.run(["git", "log", "-1", "--format=%h", "--", "crates/frost"],
                            capture_output=True, text=True, cwd=DOCS.parent).stdout.strip()
    result = {
        "frost_engine_commit": commit,
        "stations": int(len(np.unique(codes))),
        "station_nights": int(count),
        "frost_nights": total,
        "evenings": int(len(np.unique(dates))),
        "winters": sorted(int(y) for y in np.unique(years)),
        "minimum_temperature_mae_c": {n: float(np.mean(np.abs(lows[n] - observed))) for n in names},
        "minimum_temperature_bias_c": {n: float(np.mean(lows[n] - observed)) for n in names},
        "frost_nights_caught_by_false_alarm_rate": at_rate,
        "common_forecast_below_zero": dict(
            hits=int((phone_warns & frost).sum()), missed=int((~phone_warns & frost).sum()),
            false_alarms=int((phone_warns & ~frost).sum())),
        "at_30_percent_probability": {
            n: dict(hits=int(((scores[n] >= 0.3) & frost).sum()),
                    missed=int(((scores[n] < 0.3) & frost).sum()),
                    false_alarms=int(((scores[n] >= 0.3) & ~frost).sum()))
            for n in names if n != PHONE},
        "by_winter": {
            str(y): {"frost_nights": int(frost[years == y].sum()),
                     **{n: int(hits_at(scores[n][years == y], frost[years == y], ALLOWED,
                                       one[years == y])) for n in names}}
            for y in sorted(np.unique(years).tolist())},
        "rule": {"false_alarm_rate": ALLOWED, "difference_in_share_caught": difference,
                 "interval_95": bounds, "warnings_allowed": bool(bounds[0] > 0)},
    }

    rule = result["rule"]
    lines = [
        "# Frost: our calculation against the common forecast", "",
        "Written by `scripts/frost_verdict.py`; the rule it applies was committed before the first run.",
        "",
        f"{result['station_nights']} station nights (18:00 to 09:00, May to September, winters "
        f"{', '.join(map(str, result['winters']))}), {result['stations']} CEAZA-Met stations of the "
        f"Coquimbo region, {total} of them with frost. Every night is predicted by a fit that saw "
        f"neither that station nor that winter. Engine at `{commit}`.", "",
        f"**Verdict: {'frost warnings pass the rule' if rule['warnings_allowed'] else 'we do not beat the simple method; no frost warnings'}.** "
        f"With false alarms on {pct(ALLOWED)} of the frost-free nights, ours catches "
        f"{at_rate['ours'][str(ALLOWED)]} of {total} frost nights and the forecast corrected by its "
        f"usual error catches {at_rate[rival][str(ALLOWED)]}. Difference "
        f"{100 * difference:+.1f} points (95%: {100 * rule['interval_95'][0]:+.1f} to "
        f"{100 * rule['interval_95'][1]:+.1f}).", "",
        "«Ours» is the night physics plus a statistical fit that uses where the station sits in the "
        "terrain; this comparison does not separate how much the physics adds. These stations "
        "were used to correct the engine: the test on unseen ones is in "
        "[frost-holdout.md](frost-holdout.md). The figures that count are those of that final test: 124 of 217 frost nights caught, and about 7 warnings in 10 followed by no frost.", "",
        "## Frost nights caught, at equal false alarms", "",
        "| False alarms on frost-free nights | " + " | ".join(names) + " |",
        "|---" * (len(names) + 1) + "|",
    ]
    for r in RATES:
        lines.append(f"| {pct(r)} | " + " | ".join(
            f"{at_rate[n][str(r)]} of {total}" for n in names) + " |")
    phone = result["common_forecast_below_zero"]
    lines += ["", "## As a person would use it", "",
              "| Warn when | Caught | Missed | False alarms |", "|---|---|---|---|",
              f"| common forecast says below 0 °C | {phone['hits']} | {phone['missed']} | {phone['false_alarms']} |"]
    for n, v in result["at_30_percent_probability"].items():
        lines.append(f"| {n}: 30% probability or more | {v['hits']} | {v['missed']} | {v['false_alarms']} |")
    lines += ["", "## Night minimum temperature", "",
              "| | Mean absolute error, °C | Mean error, °C |", "|---|---|---|"]
    for n in names:
        lines.append(f"| {n} | {result['minimum_temperature_mae_c'][n]:.2f} | "
                     f"{result['minimum_temperature_bias_c'][n]:+.2f} |")
    lines += ["", f"## Each winter, false alarms on {pct(ALLOWED)}", "",
              "| Winter | Frost nights | " + " | ".join(names) + " |", "|---" * (len(names) + 2) + "|"]
    for y, v in result["by_winter"].items():
        lines.append(f"| {y} | {v['frost_nights']} | " + " | ".join(str(v[n]) for n in names) + " |")
    lines += ["", "## Limits", "",
              "- No frost warning is switched on.",
              f"- Frost is rare: at equal false alarms of {pct(ALLOWED)} most warnings, {pct(false_share)} here, are followed by no frost.",
              "- One region, winter months only. It says nothing about spring frosts after September.",
              "- Stations stand where someone installed them, seldom in the worst frost hollows.",
              "- Thresholds for equal false alarms are read off the scored nights, for every method alike.",
              "- The engine's constants were chosen by people who could see these stations.", ""]
    DOCS.mkdir(exist_ok=True)
    (DOCS / "frost-verdict.json").write_text(json.dumps(result, indent=1) + "\n")
    (DOCS / "FROST.md").write_text("\n".join(lines))
    print("\n".join(lines))


if __name__ == "__main__":
    selftest() if sys.argv[1:] == ["--selftest"] else main()
