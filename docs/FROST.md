# Frost: our calculation against the common forecast

Written by `scripts/frost_verdict.py`; the rule it applies was committed before the first run.

11793 station nights (18:00 to 09:00, May to September, winters 2024, 2025, 2026), 27 CEAZA-Met stations of the Coquimbo region, 142 of them with frost. Every night is predicted by a fit that saw neither that station nor that winter. Engine at `730568b`.

**Verdict: frost warnings pass the rule.** With false alarms on 5% of the frost-free nights, ours catches 86 of 142 frost nights and the forecast corrected by its usual error catches 66. Difference +14.1 points (95%: +6.4 to +21.0).

## Frost nights caught, at equal false alarms

| False alarms on frost-free nights | common forecast | forecast + its usual error | ours |
|---|---|---|---|
| 1% | 15 of 142 | 15 of 142 | 30 of 142 |
| 2% | 32 of 142 | 29 of 142 | 55 of 142 |
| 5% | 63 of 142 | 66 of 142 | 86 of 142 |
| 10% | 91 of 142 | 90 of 142 | 108 of 142 |
| 20% | 110 of 142 | 110 of 142 | 119 of 142 |

## As a person would use it

| Warn when | Caught | Missed | False alarms |
|---|---|---|---|
| common forecast says below 0 °C | 2 | 140 | 14 |
| forecast + its usual error: 30% probability or more | 49 | 93 | 344 |
| ours: 30% probability or more | 64 | 78 | 320 |

## Night minimum temperature

| | Mean absolute error, °C | Mean error, °C |
|---|---|---|
| common forecast | 3.12 | +1.82 |
| forecast + its usual error | 2.88 | +0.41 |
| ours | 2.54 | +0.50 |

## Each winter, false alarms on 5%

| Winter | Frost nights | common forecast | forecast + its usual error | ours |
|---|---|---|---|---|
| 2024 | 61 | 25 | 26 | 38 |
| 2025 | 33 | 14 | 14 | 16 |
| 2026 | 48 | 25 | 27 | 28 |

## Limits

- Provisional: the engine has two errors under correction (no sun after sunrise; the soil starts at air temperature). No frost warning is to be switched on from these figures.
- Frost is rare: at equal false alarms of 5% most warnings, about 7 in 8 here, are followed by no frost.
- One region, winter months only. It says nothing about spring frosts after September.
- Stations stand where someone installed them, seldom in the worst frost hollows.
- Thresholds for equal false alarms are read off the scored nights, for every method alike.
- The engine's constants were chosen by people who could see these stations.
