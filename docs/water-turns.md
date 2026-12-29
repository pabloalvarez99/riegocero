# Water by turns

`web/tests/water-turns.test.ts`: water reaches the farm every 3rd, 5th or 8th day (2, 4 or 7 days without). The
farmer answers «no» on the days between, or does not open the page, and on the turn does what the card says. Hot
summer weather, twelve crops, seven soils, four emitters, both ends of soil water, rooting depth and wetted share;
2,688 parcels, six turns.

| Days without water | 2 | 4 | 7 |
|---|---|---|---|
| A single run larger than the soil holds | 0 % | 0 % | 0 % |
| A day's runs larger than the soil class can hold | never | never | never |
| Card asks, of what the crop used since the last turn | 86 % | 70 % | 49 % |
| Parcels not full again after a turn | 32 % | 59 % | 81 % |
| Parcels thirsty at some point | 40 % | 72 % | 94 % |
| … of which even a full refill every turn would not avoid | 27 % | 53 % | 81 % |
| Parcels draining more than 5 % of the water | 18 % | 2 % | 4 % |

Opening the page daily or not gives the same figures.

- **Safe:** no run and no day asks for more than the soil holds, and no turn is refused.
- **Not good enough:** the card does not bring the crop back. It gives today's use plus one store of what is easy to
  take up, and leaves the rest for the following days. A farmer on turns has no following days.
- Much of the thirst is the turn itself: the soil cannot carry the crop that long. The rest (13, 19 and 13 points)
  would go with a card that knows the next turn is days away and fills the root zone, in several runs.
- The drainage after 2 days comes from shallow or barely wetted root zones that the class average overstates.

## The turn: what it asks and what goes below the roots

mm over the whole field (1 mm = 10 m³/ha), mean of six turns, per parcel.

| Days without water | 2 | 4 | 7 |
|---|---|---|---|
| Asks, median (9 in 10 under) | 15.6 (21.3) | 23.2 (34.5) | 26.6 (40.4) |
| Asks, most | 22.8 | 38.1 | 60.9 |
| Of the use since the last turn | 86 % | 70 % | 49 % |
| Lost below the roots, median (9 in 10 under) | 0.4 (0.8) | 0.0 (0.6) | 0.0 (0.4) |
| Parcels losing nothing | 28 % | 63 % | 86 % |
| Worst share lost | 30 % | 44 % | 44 % |

After 7 days: typically nothing is lost and about half of what was used is asked for. The largest volume lost is
16.9 mm (169 m³/ha) of 38.9 asked: olive on sand, roots 1.2 m, 30 % wetted, whose whole root zone holds 18 mm. The
largest share is 9 of 20.4 mm (44 %): avocado on sand, 7.5 mm in the whole root zone.

**Why it is lost.**

- After 4 and 7 days: the ground is smaller than the figure assumes. Of the parcels losing over 5 % (65 and 98), 62
  and all 98 could not take what is asked even bone dry. The card sizes the turn on an average root zone of the soil
  class; these have the low end of its water, shallow roots and a narrow wet strip.
- After 2 days, the 471 parcels losing over 5 % are mostly timing: if the whole day's use were already gone when the
  water went in, only 15 would still lose that much. The water goes in before the plant has used today's share.

To fix it the card has to ask «every how many days do you get water?» and the engine (`crates/water`) has to take it.
Not done here: it changes the dose.

## The warning: «cerca de X días con sed aunque llenes hoy»

`thirstyDays(everyDays, card)` in `web/src/thirst.ts`: the days from one turn to the next, less the days a full wetted
root zone lasts (`card.holds_days`, from the engine: the middle of the soil class over the day's demand), rounded.
`everyDays` is the answer to «¿cada cuántos días te llega el agua?». It does not change the dose.

Beside the simulation with the root zone filled on every turn:

| Water every | 3 days | 5 days | 8 days |
|---|---|---|---|
| The warning says, days | 0.6 | 2.0 | 4.7 |
| The simulation gives | 0.4 | 1.3 | 3.5 |
| Within 1 day | 97 % | 78 % | 63 % |
| Within 2 days | 100 % | 94 % | 80 % |
| Says too few by over a day | 0 % | 1 % | 2 % |

It errs to the side of more thirst, because the engine takes the shallowest published root depth. A poor, shallow or
barely wetted ground can still have more. It is the soil of the figure, not a reading of this farm.
