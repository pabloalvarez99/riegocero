# Splitting the runs further: the rule, written before running it

**Question.** Potato in sand has 17 thirsty days a season. The card already splits the day into runs no larger than the
least its soil class holds (5 a day there). Does splitting finer, **with the same water**, take the thirst away without
hurting any other crop or soil?

**Already seen.** For potato alone, with the weather known, doubling every run: 6.9 to 0.7 thirsty days. Nothing for
other crops, for a cap, or with the real forecast. The present number of runs for four crops on one summer day.

**The rule tried.** When the card already needs two or more runs: twice as many, but not beyond 6 (and never fewer than
it asked). A card with one run is left alone. Only the number of runs changes; the minutes of the day do not.

**It goes in only if**, over twelve crops, seven soils and soil not told, four emitters, six stations, two seasons, with
the real forecast and with the weather known:

1. the water applied is the same;
2. thirsty days of potato in sand fall by half or more;
3. no crop on any soil gains more than 0.1 thirsty days;
4. no card asks more than 6 runs where it asked 6 or fewer.

Beside it, not part of the verdict: doubling without a cap, and how many card days change.

## Result: it does not pass as written. Not put in the card.

`SPLIT=1 ... scripts/season.ts`.

| | Thirsty days, all | Potato in sand | Water | Crop and soil gaining most |
|---|---|---|---|---|
| Real forecast, as is | 0.58 | 10.6 | 16.51 % over | |
| Real forecast, doubled to 6 | 0.45 | **6.5 (-39 %)** | 16.51 % | almond on sand +0.02 |
| Weather known, as is | 0.57 | 17.2 | 6.74 % over | |
| Weather known, doubled to 6 | 0.30 | 4.4 (-74 %) | 6.74 % | table grape on loamy sand +0.04 |

| Condition | Got | |
|---|---|---|
| Same water | identical | holds |
| Potato in sand, thirst down by half | 39 % real, 74 % known | **fails with the real forecast** |
| No crop on any soil gains over 0.1 days | at most +0.04 | holds |
| No card goes beyond 6 that was within it | by construction | holds |

- Removing the cap barely helps (6.2 days). What is left with the real forecast is water that falls short on some days,
  which more runs cannot give.
- The card already splits: up to 9 runs a day, 5 for potato in sand. «Twice, morning and evening» would not describe it.
- It would change the runs on 14.6 % of card days. The page needs no new field: it reads `pulses` and the minutes.
- If a 39 % gain with no harm is wanted anyway, it is one line in `crates/water/src/plan.rs`. That is a decision, not
  a result.
