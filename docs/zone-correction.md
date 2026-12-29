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
