# Does the card correct itself?

`web/tests/follow-correct.test.ts`, 14 days, the forecast wrong the same way every day, soil full on
the first morning. Share of 77,376 parcels where the crop is stressed at some point.

| Scenario | Today's card (`fe17a25`) | Puts back what was missing | Also learns the bias (from day 4) |
|---|---|---|---|
| Forecast right | 0 % | 0 % | 0 % |
| Forecast 30 % low | 79 % | 35 % | 9 % |
| Forecast 30 % high | 0 % | 0 % | 0 % |
| 30 % low, not watered every 4th day | 87 % | 59 % | 56 % |
| Half given every 3rd day | 48 % | 20 % | 20 % |
| Rain announced, never falls | 0 % | 0 % | 0 % |
| 30 % low, 20 mm on days 4 and 9 | 62 % | 35 % | 0 % |

- "Low" means the forecast implies 70 % of what the crop then uses; "high", 130 %.
- The second and third columns are reference cards written inside the test: what knowing the past
  allows. They are not the product.
- What is left in the second column does not go away with time: repaying yesterday leaves the card
  short by today's error every day.
- With the forecast 30 % high no crop suffers, but in every parcel more than 5 % of the water drains,
  and repaying the past does not change that.
- "Less" is simulated as half. Weather of past days is taken as exact; a real one has its own error.
- The first column differs from `docs/card-error.md` (66 %) because the soil there started one day
  short and the amounts were wrong by 30 % of the card's figure rather than of the crop's use.
