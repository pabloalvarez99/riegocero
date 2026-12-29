# Does the card correct itself?

`web/tests/follow-correct.test.ts`, 14 days, the forecast wrong the same way every day, soil full on
the first morning. Share of 77,376 parcels where the crop is stressed at some point.

| Scenario | `fe17a25` | `b293b64`, anytime | `b293b64`, from day 4 |
|---|---|---|---|
| Forecast right | 0 % | 0 % | 0 % |
| Forecast 30 % low | 79 % | 37 % | 17 % |
| Forecast 30 % high | 0 % | 0 % | 0 % |
| 30 % low, not watered every 4th day | 87 % | 58 % | 58 % |
| Half given every 3rd day | 48 % | 21 % | 21 % |
| Rain announced, never falls | 0 % | 0 % | 0 % |
| 30 % low, 20 mm on days 4 and 9 | 62 % | 36 % | 5 % |

`b293b64` is the calculation before the page is connected to it. No card may run the system more
than 24 hours, so where the crop uses more than the system gives, stress remains and the card says
the system falls short. A first version of this table used reference cards without that limit and
was too optimistic (9 % instead of 15 % for a card that learns the bias).

- "Low" means the forecast implies 70 % of what the crop then uses; "high", 130 %.
- The test requires no stress that a reference card, which only puts back what was missing, would
  have avoided. Day one cannot be corrected: nothing has been observed yet.
- With the forecast 30 % high no crop suffers. `fe17a25` drains more than 5 % of the water in every
  parcel; `b293b64` in none.
- "Less" is simulated as half. Weather of past days is taken as exact; a real one has its own error.
- An unanswered day counts as watered as told. The test always answers.
