# Eleven things the card must never do to the person who irrigates

Written before the property tests. Each one is to hold for any valid input, not for chosen examples.
"Water" is the net water the card says to put back today, or its running time.
**Status:** 1 to 11 and continuity have property tests. 3, 5 and continuity of the dose failed on `b1f5889`
and hold since the rule that followed, and continuity of the start times since 29-12. One case still
fails (see below).

| # | Invariant | Old defect that must make it fail |
|---|---|---|
| 1 | Every valid input gives finite, non-negative, ordered figures, and no run over 24 h said to fit | running times over 24 h |
| 2 | No pulse puts in more than the wetted root zone holds, and today never exceeds the whole root zone | the whole dose in one go; the store taken as all the soil, not the wetted part |
| 3 | A hotter day, or less rain, never asks for less water today | none known before the one below |
| 4 | Soil that holds more water never shortens the days between waterings nor adds pulses | none known: plant one |
| 5 | "I don't know" never gives a more reassuring answer than any real answer | none known before the one below |
| 6 | A watering left unanswered never yields a figure, nor a "wait for rain" | a farmer who never answers was reassured; waiting on an unconfirmed watering |
| 7 | A long record gives the same figure after its old days are folded in | water already repaid was asked again after 14 days |
| 8 | Every pulse starts and ends within the day, also on 23 h and 25 h days | pulses before the day began or past its end |
| 9 | The same flow in other units gives the same figure; what is saved reads back unchanged | none known: plant one |
| 10 | Colder air never gives warmer ground, and a higher frost probability never delays the alarm | none known: plant one |
| 11 | No sequence of watering, correcting the date, reloading or changing day lowers what is short, save for rain fallen, water counted or soil found wet down to the roots | a typed date erased what was never watered |

## What failed on `b1f5889`

These are failures of the engine. For 3, the call with no record of past days: the page always hands the engine a record,
so its card never showed the step below.

**3.** Today's water dropped from the whole shortfall to one day's use when the shortfall stopped
fitting. Citrus, loam, drip 4 L/h at 1 x 3 m, 7 days without water, mid season, tmin 14, dew point 11,
wind 2 m/s at 10 m, sun 30 MJ/m2, latitude -30.6, 281 m, day 10: 24.1 mm at tmax 23.25, 3.5 mm at 23.50.
The same step, from the rain side: a little more rain asked for more water.

**5.** An unknown soil was taken as the average of all, so it lasted longer than sand: 2.2 days of
table grape against 1.4.

With a record and a system just short of the use, 0.1 C moved the engine's figure from 4.3 to 48 mm. The page reaches the
engine this way; at 48 mm it printed no irrigation time, only that the system cannot keep up, with too many hours.

## What still fails

**11, when the phone's clock goes back** (flat battery, wrong date): the days of the record are then in
the future, they are not counted, and what was short can drop to nothing.

## What the tests allow

Each random test counts the cases in which its check had something to compare, and fails under one in
twenty. For 11, after days without a card what is short is what the last card had short, since the typed
date covers the days since. The property drives `history.ts` and `ledger.ts` as the page does; the page's
own glue in `main.ts` is under `web/scripts/debt.mjs`, which walks the page itself in a browser with
its clock moved.

With the phone's clock gone back, a typed date drops what was short: the record holds days that are
now ahead, and they are not counted. The small case is skipped and named in `gate-exceptions.json`.
After more days away than the forecast serves, the day no longer served is taken at the use of the
oldest day still served: with a use that changes from day to day the figure may be that much lower.

Warmer weather may lower the figure only as far as FAO-56 lowers the daily use (at most 0.2 mm a
day) and the rain that evaporates. The use can fall because with weak sun and little wind the warmer
ground loses more long-wave heat than it gains; one such day is checked against a separate calculation.
The days tried lie between 17 and 45 S. Pulses may differ by one where only floating-point rounding does it. Invariant 10 sees the
ground only while it is colder than the air: the engine reports no warming.
