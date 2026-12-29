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

To fix it the card has to ask «every how many days do you get water?» and the engine (`crates/water`) has to take it.
Not done here: it changes the dose.
