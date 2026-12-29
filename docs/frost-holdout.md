# Final test of the frost warnings

Committed before any of these observations or forecasts was read. The 27 stations used so far
have been seen: they may be used to correct the engine, not to prove it.

## Stations set apart

Every CEAZA-Met station not used before, between -32.2 and -28.4 degrees of latitude, below
2000 m, reporting since before May 2025 and after September 2024; an island and a raft are left
out. This reaches the Huasco and Choapa valleys, outside the area used so far. INIA220 has no air
temperature sensor and will contribute no night.

| Code | Name | Latitude | Longitude | Height, m |
|---|---|---|---|---|
| 5 | La Serena [El Romeral] | -29.754 | -71.257 | 162 |
| CACH | Cachiyuyo | -29.057 | -70.905 | 950 |
| CAN | Canela | -31.391 | -71.413 | 350 |
| CHHT | Huintil | -31.573 | -70.998 | 590 |
| CHILL | Salamanca [Chillepín] | -31.886 | -70.714 | 887 |
| CT | Caleta El Toro | -30.740 | -71.700 | 23 |
| FJEDDY | Fray Jorge Eddy | -30.657 | -71.665 | 230 |
| INIA220 | Huentelauquen [INIA] | -31.588 | -71.510 | 22 |
| INIA221 | Quilimari [INIA] | -32.119 | -71.460 | 27 |
| INIA65 | Vallenar [INIA] | -28.581 | -70.798 | 470 |
| INIA74 | Camarico [INIA] | -30.701 | -71.326 | 248 |
| INILLA | Illapel | -31.648 | -71.197 | 275 |
| LLH | Llanos de Huanta | -29.827 | -70.354 | 1696 |
| LVIL | Los Vilos | -31.909 | -71.514 | 10 |
| MARPCH | Punta de Choros | -29.247 | -71.468 | 7 |
| MIN | Mincha Sur | -31.594 | -71.422 | 50 |
| TIL | Tilama | -32.082 | -71.163 | 499 |

`frost-holdout.sha256` holds the SHA-256 of every downloaded file (CEAZA-Met air temperature and
Open-Meteo day-ahead forecasts, winters 2024 to 2026). The observations are not committed.

## Rule

- Nights of May to September. Frost is a station night whose 2 m temperature went below 0 C.
- Ours is `+ both`, fitted on the 27 earlier stations only, never on the winter being predicted.
  The rival is the same forecast corrected by its average error for each hour, fitted the same way.
- Each is allowed false alarms on 5% of the nights without frost.
- Warnings may be switched on only if ours catches more frost nights than the rival, the whole 95%
  interval of the difference (resampling evening dates) is above zero, and there are at least 30
  frost nights. With fewer, the test cannot tell and warnings stay off.
- The test is run once, with the engine as committed at that moment. No station or night is removed
  afterwards. Whatever it says is published.

## Changes before the run

Made on 2026-12-29, with nothing of these stations read.

- The corrected physics needs forecast sunshine: those files were added to the fingerprint and
  none of the earlier ones changed.
- A second rival joins the rule: the common forecast moved to the station's height by the standard
  lapse rate, 6.5 C per km, with nothing fitted. Warnings need ours to beat **both** rivals, each
  with the whole 95% interval above zero.
- A second sealed test over 12 of these 17 stations was committed separately (76ab9f1) without
  knowing of this one, and withdrawn (006f457). Its files were downloaded, never read or run, and
  deleted. This is the only final test.

## How to run it

After the engine is finished and judged good enough on the earlier stations:

    python3 scripts/frost_holdout.py check
    RIEGOCERO_DATA=data/holdout python3 scripts/verify_frost.py prepare
    # station_nights over data/holdout, as for the earlier stations
    python3 scripts/frost_holdout.py judge

Do not run `verify_frost.py score` or anything else that reads the observations in `data/holdout`
before that.

## Result

Run once on 2026-12-29 with engine a890132. `frost-holdout.json` has the figures.

15 of the 17 stations contributed (INIA220 has no air temperature; CT gave no usable night), 5,784
station nights, 217 with frost. Each method was allowed the
same 278 false alarms.

| | Frost nights caught, of 217 | Mean error of the night minimum |
|---|---|---|
| **Ours** | **124** | 2.5 C |
| Forecast + its usual error | 112 | 3.0 C |
| Forecast at station height | 111 | 3.7 C |
| Common forecast | 108 | |

Ours beats both rivals, and the whole 95% interval of each difference is above zero: 1.3 to 9.8 and
1.1 to 10.5 points of frost nights. **By the rule committed beforehand, warnings may be switched
on. They have not been.**

**«Ours» is the night physics plus a statistical fit** that uses where the station sits in the
terrain. The test does not separate how much the physics adds.

What that does not mean:

- The interval resamples dates, not stations, and the spread between stations was not looked at.
- It still misses 93 frost nights in 217, about 4 in 10.
- At that threshold about 7 warnings in 10 (278 of 402) are followed by no frost.
- The gain over the simple rivals is small, 12 or 13 frost nights, and the lower end of each
  interval is close to zero.
- Winters 2024 to 2026, stations of one region and its neighbours. No field, only weather stations.
