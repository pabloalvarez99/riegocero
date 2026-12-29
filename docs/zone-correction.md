# A correction for the zone: the rule, written before running it

**Question.** The model's days gone ask for about 11 % more crop use than the stations of Limarí measure
(`docs/season-test.md`). Would one factor for the zone take that water back without leaving the plant thirsty?

**Already seen.** The ratio over all six stations and both seasons together (+14 % day ahead, +11 % days gone). Not
seen: the ratio of any station or season apart, and any run of the season with a factor.

**Fit.** Stations TLH, INIA305 and INIA66, season 2024-25 only. `k` = season total of reference use from the station,
over the same total from the model's days gone, rounded to two decimals. One number, no month or crop terms.

**Test.** Stations PICHA, RPL and INIA319, season 2025-26 only: other places and another year. Every watering of the
card is multiplied by `k`, which is what scaling all its crop use by `k` does while no rain wait or cap comes in. The
day-ahead forecast is the real one.

**It passes only if, on the test set, all of these hold:**

1. water beyond use goes down;
2. thirsty days a season, averaged over parcels, rise by no more than 0.5;
3. the share of parcels with any thirsty day rises by no more than 2 points;
4. no crop gains more than 1 thirsty day on average.

Beside it, not part of the verdict: the same with fit and test swapped, and what `k` does to the seven trial orchards.

**Whatever the result, it does not go into the card without the orchestrator's decision.**

## Result: it does not pass. Do not correct.

`ZONE=1 ... scripts/season.ts`. `k` = 0.89 from the fit half. RPL 2025-26 has too many days without the station (the
season test's own limit of 14), so the test half is PICHA and INIA319, season 2025-26.

| Test half | Thirsty days | Parcels with any | Water beyond use | Drained |
|---|---|---|---|---|
| as is | 2.1 | 8.7 % | 12.7 % | 12.3 % |
| with 0.89 | **30.6** | **42.1 %** | 0.3 % | 3.5 % |

| Condition | Asked | Got | |
|---|---|---|---|
| Water beyond use goes down | yes | 12.7 → 0.3 % | holds |
| Thirsty days rise at most 0.5 | ≤ 0.5 | +28.5 | **fails** |
| Parcels with any thirst rise at most 2 points | ≤ 2 | +33.4 | **fails** |
| No crop gains more than 1 day | ≤ 1 | potato +81 | **fails** |

Swapped (factor 0.92 fitted on PICHA and INIA319, tried on the fit half): water beyond use 18.1 → 8.7 %, thirsty days
0.08 → 0.36, parcels with any 1.2 → 1.9 %, but potato +2.7 days: it fails the fourth condition too.

**Why.** The stations do not agree. Station over model, one season at a time: INIA305 0.84, INIA319 0.88, TLH 0.91,
INIA66 0.92, PICHA 0.96. A factor of 0.89 leaves PICHA about 7 % short every day, and the card cannot see it: its
record believes what it asked for was enough, so the shortfall adds up all season. The water over is, in part, the
margin against a drift that nothing on the phone measures.

**The trial orchards** (arithmetic on `docs/trials-comparison.md`, card over applied times 0.89): mandarin 0.91, 0.83,
1.15; avocado 0.97, 1.02, 1.44; table grape 1.57. Still 4 of 7 within 15 %, not the same four. It would take back part
of the excess at three of them (Camarico, Tabalí, grape) and take Chilecito below what was applied.

What could make a correction safe, none of it tried: a soil or plant reading that closes the loop (a probe, or the
hand test every week or two), or a factor per station where one exists, checked over several years.
