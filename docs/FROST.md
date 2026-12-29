# Frost: our calculation against the common forecast

Written by `scripts/frost_verdict.py`; the rule it applies was committed before the first run.

11631 station nights (18:00 to 09:00, May to September, winters 2024, 2025, 2026), 27 CEAZA-Met stations of the Coquimbo region, 142 of them with frost. Every night is predicted by a fit that saw neither that station nor that winter. Engine at `a890132`.

**Verdict: frost warnings pass the rule.** With false alarms on 5% of the frost-free nights, ours catches 87 of 142 frost nights and the forecast corrected by its usual error catches 66. Difference +14.8 points (95%: +4.9 to +22.4).

«Ours» is the night physics plus a statistical fit that uses where the station sits in the terrain; this comparison does not separate how much the physics adds. These stations were used to correct the engine: the test on unseen ones is in [frost-holdout.md](frost-holdout.md). The figures that count are those of that final test: 124 of 217 frost nights caught, and about 7 warnings in 10 followed by no frost.

## Frost nights caught, at equal false alarms

| False alarms on frost-free nights | common forecast | forecast + its usual error | ours |
|---|---|---|---|
| 1% | 15 of 142 | 15 of 142 | 28 of 142 |
| 2% | 32 of 142 | 29 of 142 | 55 of 142 |
| 5% | 63 of 142 | 66 of 142 | 87 of 142 |
| 10% | 89 of 142 | 90 of 142 | 106 of 142 |
| 20% | 110 of 142 | 110 of 142 | 120 of 142 |

## As a person would use it

| Warn when | Caught | Missed | False alarms |
|---|---|---|---|
| common forecast says below 0 °C | 2 | 140 | 14 |
| forecast + its usual error: 30% probability or more | 48 | 94 | 332 |
| ours: 30% probability or more | 61 | 81 | 324 |

## Night minimum temperature

| | Mean absolute error, °C | Mean error, °C |
|---|---|---|
| common forecast | 3.11 | +1.80 |
| forecast + its usual error | 2.88 | +0.41 |
| ours | 2.54 | +0.37 |

## Each winter, false alarms on 5%

| Winter | Frost nights | common forecast | forecast + its usual error | ours |
|---|---|---|---|---|
| 2024 | 61 | 25 | 26 | 36 |
| 2025 | 33 | 14 | 14 | 15 |
| 2026 | 48 | 25 | 27 | 27 |

## Limits

- No frost warning is switched on.
- Frost is rare: at equal false alarms of 5% most warnings, 87% here, are followed by no frost.
- One region, winter months only. It says nothing about spring frosts after September.
- Stations stand where someone installed them, seldom in the worst frost hollows.
- Thresholds for equal false alarms are read off the scored nights, for every method alike.
- The engine's constants were chosen by people who could see these stations.
