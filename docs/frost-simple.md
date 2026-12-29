# Frost: our calculation against the simplest method

**Superseded for the warnings.** These are the stations used to build the engine. In the final test on stations nobody had looked at ([frost-holdout.md](frost-holdout.md)), about 7 warnings in 10, not 7 in 8, were followed by no frost.

`scripts/compare_simple_frost.py`. Nights 18:00 to 09:00, May to September 2024-2026, day-ahead
forecast, CEAZA-Met stations. Every night is predicted by a fit that saw neither that station nor
that winter. Frost: the station's 2 m temperature went below 0 °C.

27 stations, 11631 nights, 142 with frost; station minus forecast height: median +2 m, extremes -14 to +31 m

| Method | Error of the night minimum, K | Bias, K | Frosts caught, 5 % false alarms | Warnings that come true | Below zero: caught / false |
|---|---|---|---|---|---|
| forecast moved to station height | 3.10 | +1.79 | 65 of 142 | 10 % | 2 / 14 |
| forecast + its usual error by hour | 2.88 | +0.41 | 66 of 142 | 10 % | 7 / 58 |
| ours (terrain + drainage physics, fitted) | 2.54 | +0.37 | 87 of 142 | 13 % | 25 / 92 |

ours minus «forecast moved to station height», share of frosts caught: 95 % interval +7 to +23 points

ours minus «forecast + its usual error by hour», share of frosts caught: 95 % interval +5 to +22 points

- **Ours catches more frosts than the simple method**, at the same number of false alarms.
- **It is still a weak warning**: it misses about 4 frosts in 10, and only about 1 warning in 8 is
  followed by frost. The page offers no frost warning.
- Moving the forecast to the station's height changes almost nothing: the forecast service already
  answers for the height of the point asked.
- Errors found in the physics and what fixing them did: `frost-cold-bias.md`.
- Stations are not orchards; nothing has been checked in a field.
