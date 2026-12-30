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
- A day the card said to wait counts no water unless the farmer says they watered anyway, or that they do not remember.

## Water lost when it rains, or is said to

Lost because of our watering: what drains at once, plus what a later rain could not store because we
had filled the soil. Rain beyond all the soil could ever lack is lost whatever anyone does, and is
left out. The reference card knows exactly what rain fell, and nothing about rain to come. Share of
parcels losing more than 5 % of the water applied, measured on `main` `cbff180`:

| Scenario, soil on the first morning | Ours | Reference card | Ours worse by 5 points | Rain lost whatever we do |
|---|---|---|---|---|
| Announced, never falls; full | 20 % | 0 % | 20 % | none falls |
| Announced, never falls; one day short | 0 % | 0 % | 0 % | none falls |
| 20 mm on days 4 and 9; full | 80 % | 74 % | 0 % | 64 % of parcels |
| 20 mm on days 4 and 9; one day short | 72 % | 70 % | 0 % | 64 % of parcels |

- With rain that falls, our card never loses much more than one that had watered knowing only the
  past: the loss comes from watering before a rain that could not be counted on.
- With rain that never falls, the loss is ours. After «wait», the card gives the day waited and the
  day ahead. If the soil was full the morning it said to wait, one of the two does not fit. It
  assumes a day's use was already missing; `START=one-day` runs the test that way, where the
  crops that hold less than a day's use are then stressed from the first morning (19 %).
- An earlier count on older crop tables (19 % and 55 %) saw only the water that drained as it was applied.

