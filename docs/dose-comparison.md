# Our dose against the simple method and the FAO table

`scripts/compare_dose.ts` with the coefficients used in Chile (`DATA.md`): 780 invented but ordinary cases (13 crops, sand, loam and
clay, five days from winter to a heat wave, four drip layouts, all data known). "Simple" is
reference evapotranspiration times the tabulated mid-season Kc (FAO-56 table 12), no soil. The FAO
table is table 4 of Irrigation Water Management Training Manual 4, approximate net depth by soil and
rooting depth.

Nothing here is checked against soil moisture or yield in a field. It says how the methods differ,
not which one the crop prefers.

## Where we do not win

- **The daily amount is the simple method.** Irrigating every day, ours over ET0 x Kc has a median
  of 1.03 (5th to 95th percentile 0.86 to 1.18, from 0.86 to 1.28). The difference is FAO-56
  equation 62, the Kc correction for wind and humidity, and the mid-season values used in Chile
  (lower for avocado, higher for table grapes). A table and a multiplication get the rest.
- **Soil does not change the daily amount.** It changes how many pulses it goes in.
- **After a week without water we do not put all of it back.** Median 0.38 of seven days' use: today we
  give what one application can put into the wetted soil (FAO-56 table 22 depletion, the same on a hot
  day as on a mild one) or the day's use if that is more, and say that water is still missing.
- **Forecast error.** Our ET0 matches CEAZA-Met's on station days to 0.08 mm/day (`DATA.md`); that
  says nothing about the error of tomorrow's forecast, which the simple method shares.

## Where we differ usefully, according to our own soil model

- In 22 % of the cases one day of the simple dose is more than the wet bulb holds; applied at once,
  51 % of it would drain. We split those into pulses (22 % of cards). The wet bulb (table 19 lowest
  water, 30 % wetted, table 22 depletion) is the same model the engine uses, so this is consistency,
  not evidence.
- In 2 % of the cases the system cannot give the day's use in 24 hours. We say so; the other two
  methods print a number.
- The FAO table depth is larger than the wet bulb holds in every case, and its interval comes to a
  median 12 days (up to 64). It is meant for wetting the whole surface; it should not be used for
  drip.
- With data missing we give one figure and name what was assumed.

## The change of 29-12-2026: today's water no longer jumps

In the engine called without a record of past days, a shortfall that stopped fitting dropped to one day's use:
0.25 °C more could turn 24 mm into 3.5 mm. The page's card always passes a record and did not do this
(see the [changelog](../CHANGELOG.md) for what changed there).
Against the engine before it, on the 780 cases above (gross depth, no record of past days, so not the page's cards):

| Days since watering | Cases that change | Ask more | Ask less | Median ratio of those that change | Range |
|---|---|---|---|---|---|
| 1 | 0 | 0 | 0 | 1 | 1 |
| 3 | 325 | 275 | 50 | 1.59 | 0.55 to 3.0 |
| 7 | 542 | 475 | 67 | 2.25 | 0.48 to 6.8 |

The ones that ask less are cold days: the soil gives up more of its water before the crop feels it, and the
old engine asked for all of a shortfall that this rule caps at the tabulated application. The rest stays owed.
