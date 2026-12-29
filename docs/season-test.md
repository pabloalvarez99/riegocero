# One season, September to April, with real forecast errors

`scripts/season.ts`: each morning the card gets the forecast made the day before and the model's account of the days
gone (Open-Meteo), keeps its record with the page's own functions, and the farmer does what it says. The crop uses
what the weather station of the place measured (CEAZA-Met, FAO-56). Six stations of Limarí, seasons 2024-25 and
2025-26, twelve crops, seven soils and «I do not know», four emitters; each parcel tried with both ends of the soil's
water, rooting depth and wetted share. «Thirsty» is a day on which the root zone is short of more than the crop gives
up without stress.

**In short:** 0.6 thirsty days in a season of 242 on average, and 3 % of parcels with any. Potato is the exception
(3.9 days, 20 % of parcels): its shallow roots in sand hold less than a day's use. **The water is not spared: 16.5 %
more than the crop used, and 14.9 % drains below the roots.** With the weather known exactly it would be 6.7 %; the
rest goes with a model that asks for 11 to 14 % more than the stations measure.

## Parcel by parcel

53,760 parcel seasons of 242 days. Averages hide a short and bad tail.

| | Median | 9 in 10 are under | 99 in 100 are under | Worst |
|---|---|---|---|---|
| Thirsty days a season | 0 | 0 | 18 | **132** |
| Water beyond use | 18.2 % | 26.0 % | 31.4 % | 31.9 % |

97 % of parcels never have a thirsty day.

- **Most thirst:** potato on sand, soil not told to the card, PICHA 2025-26, roots 0.4 m, 30 % wetted, available water
  0.05: thirsty on 132 of 242 days, while still 8 % over.
- **Most water over:** olive on clay, soil not told, INIA305 2025-26, roots 1.7 m, 40 % wetted: 32 % over, never
  thirsty.

## Causes

`CAUSES=1 ... scripts/season.ts`: the weather known exactly, and one thing changed at a time.

### The 6.7 % over with perfect weather: today is sized by the last three days

Same parcels in every row (twelve crops on loam, one emitter, so the figures differ a little from the tables above).

| With the weather known, and | Water beyond use | Thirsty days |
|---|---|---|
| nothing changed | 6.6 % | 1.0 |
| today sized by today's use, not the mean of the last three days | **0.1 %** | **1.9** |
| no rain at all | 6.7 % | 1.0 |
| the record counting all the rain, not half less 1 mm | 6.6 % | 1.0 |
| today's use and no rain | 0.1 % | 2.6 |

The card's own crop use matches the truth's to 0.03 %, so it is not the coefficients. It is `crates/water`: today's
figure is the larger of the last three days' mean and today's forecast over 1.2. Use goes up and down from day to day;
a day sized short is repaid the next morning, a day sized long drains and is never credited. That margin is also what
keeps the thirst down: taking it away nearly doubles the thirsty days.

### The potato's thirst: each run is larger than its ground holds

The same water and weather, each of the card's runs split in equal parts:

| Runs | as the card says | twice as many | four times | eight times |
|---|---|---|---|---|
| Thirsty days a season (potato, soil told) | 6.9 | **0.7** | 0.1 | 0.1 |

So the water is enough and arrives in too few pieces. The card sizes a run by what an average ground of the class
holds; the thirst sits in the grounds that hold less: sand 17.2 days, low end of available water 13.5, roots 0.4 m
12.8, 30 % wetted 11.4, against 0.2, 1.0 and 2.3 at the other ends. A potato ground can hold under 2 mm and use 6 mm
a day.

Station seasons: TLH 2024-25 (0 days filled); TLH 2025-26 (2 days filled); PICHA 2025-26 (0 days filled); RPL 2024-25 (0 days filled); INIA305 2024-25 (5 days filled); INIA305 2025-26 (4 days filled); INIA319 2024-25 (8 days filled); INIA319 2025-26 (5 days filled); INIA66 2024-25 (6 days filled); INIA66 2025-26 (4 days filled)

Reference use beside the station's: day-ahead forecast +14 %, the model's days gone +11 %. Rain a season: 18 mm.

| | Thirsty days a season | with perfect weather | Parcels with any | Water beyond use | with perfect weather | Drained below the roots |
|---|---|---|---|---|---|---|
| all | 0.6 | 0.6 | 3 % | 16.5 % | 6.7 % | 14.9 % |

| | Thirsty days a season | with perfect weather | Parcels with any | Water beyond use | with perfect weather | Drained below the roots |
|---|---|---|---|---|---|---|
| table_grape | 0.3 | 0.5 | 2 % | 15.9 % | 6.3 % | 14.3 % |
| wine_grape | 0.0 | 0.0 | 0 % | 15.9 % | 6.3 % | 14.5 % |
| avocado | 0.1 | 0.0 | 1 % | 19.1 % | 9.3 % | 16.8 % |
| citrus | 0.0 | 0.0 | 0 % | 15.9 % | 6.5 % | 14.6 % |
| olive | 0.1 | 0.0 | 1 % | 18.9 % | 8.0 % | 16.8 % |
| walnut | 0.0 | 0.0 | 0 % | 16.9 % | 6.8 % | 15.1 % |
| almond | 0.8 | 0.2 | 4 % | 16.0 % | 6.5 % | 14.5 % |
| cherry | 0.5 | 0.0 | 2 % | 15.9 % | 6.4 % | 14.4 % |
| peach | 0.1 | 0.0 | 1 % | 15.8 % | 6.3 % | 14.3 % |
| alfalfa | 0.2 | 0.0 | 1 % | 17.2 % | 7.0 % | 15.4 % |
| potato | 3.9 | 5.2 | 20 % | 15.9 % | 6.3 % | 14.2 % |
| tomato | 0.9 | 0.8 | 5 % | 15.9 % | 6.3 % | 14.3 % |

| | Thirsty days a season | with perfect weather | Parcels with any | Water beyond use | with perfect weather | Drained below the roots |
|---|---|---|---|---|---|---|
| sand | 1.9 | 2.1 | 8 % | 16.5 % | 6.7 % | 14.8 % |
| loamy_sand | 1.4 | 1.5 | 6 % | 16.5 % | 6.7 % | 14.9 % |
| sandy_loam | 0.4 | 0.3 | 3 % | 16.5 % | 6.7 % | 14.9 % |
| loam | 0.2 | 0.3 | 2 % | 16.5 % | 6.7 % | 14.9 % |
| silt_loam | 0.2 | 0.3 | 2 % | 16.5 % | 6.7 % | 14.9 % |
| clay_loam | 0.2 | 0.3 | 2 % | 16.5 % | 6.7 % | 14.9 % |
| clay | 0.3 | 0.3 | 2 % | 16.5 % | 6.7 % | 14.9 % |
| unknown | 0.5 | 0.4 | 3 % | 16.5 % | 6.7 % | 14.8 % |

## Thirsty days a season, by crop and soil

| Crop | sand | loamy sand | sandy loam | loam | silt loam | clay loam | clay | unknown |
|---|---|---|---|---|---|---|---|---|
| table grape | 1.2 | 0.7 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 | 0.2 |
| wine grape | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| avocado | 0.4 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.1 |
| citrus | 0.3 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| olive | 0.6 | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.1 |
| walnut | 0.1 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 |
| almond | 2.8 | 2.4 | 0.3 | 0.1 | 0.1 | 0.1 | 0.1 | 0.7 |
| cherry | 2.2 | 1.4 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.5 |
| peach | 0.7 | 0.3 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.1 |
| alfalfa | 1.1 | 0.5 | 0.0 | 0.0 | 0.0 | 0.0 | 0.0 | 0.2 |
| potato | 10.6 | 8.7 | 4.1 | 2.4 | 2.3 | 2.4 | 2.7 | 3.2 |
| tomato | 3.3 | 2.2 | 0.6 | 0.2 | 0.2 | 0.2 | 0.3 | 0.7 |

The water beyond use hardly depends on the soil (the card gives the same share more on all); by crop it goes from
15.8 to 19.1 %, in the second table above.

Card days that say the system cannot keep up: 0.0 %. Refused: 0.

## What this does not show

- Every crop keeps its mid-season coefficient all season, in the card and in the truth: it tests the forecast and the
  record, not the growth stages. Real water in September and April is lower for both.
- The farmer waters every day and says so truly. Missed turns: `web/tests/water-turns.test.ts`.
- No rain forecast is given to the card, so it never waits. Little rain fell.
- The truth is a computation from a station, not a measurement of a soil or a crop. One valley system.
