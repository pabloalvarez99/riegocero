[Versión en español](README.md)

# riegocero

How long to run the drip irrigation today, without buying sensors.

> **Nobody has tested this card in a real orchard yet.** Try it on one short row first ([field trial](docs/field-trial.md)).
>
> **riegocero does not issue frost warnings.** For tonight and early tomorrow morning, check both dates on the [Chilean Meteorological Directorate’s Frost Monitor (in Spanish)](https://climatologia.meteochile.gob.cl/application/diarioe/vistaMonitordeHeladas).
>
> **Fire or rescue.** Call the fire brigade at [132](tel:132). If there’s a fire, get out if you can do so safely and call from outside. If you can’t get out, call 132 immediately and say where you are.
>
> **Medical emergency.** If someone is unresponsive, has trouble breathing, or is seriously ill or injured, call [131](tel:131) (ambulance) immediately. If you need both services, say so on the first call and, if someone else is there, ask them to call the other number.

## The problem, and who it is for

For small growers with no soil sensors or weather station. It says how many minutes to irrigate today, with its error margin. It is designed for orchards between Copiapó and Curicó, Chile.

<img src="docs/card.png" alt="A riegocero card on a phone, in Spanish, for an example plot: one run of 133 minutes, its error margin and a note that salt is not considered" width="340">

*Captured on 29 December 2026, with an example plot.*

## Three steps

1. **Answer** comuna (district), crop and drippers.
2. **Read today's card.** Next day, say whether you watered as told.
3. **Check the soil by hand** at root depth, as the card explains. If it is weak or you doubt, water.

## How far to trust it

**Against 7 orchards from Chilean trials** ([details](docs/trials-comparison.md)):
- **4 of 7 fit**: season water within 15 %.
- **3 ask for too much: 29 to 76 % more water** than was applied.
- Against INIA's estimate for avocado, from February to May the card gives 19 to 32 % **less**.

This compares calculations with those seasons' weather. It is not a field test.

**When it falls short:**
- A very dense orchard can need **15 to 20 % more** water than it says ([details](DATA.md#crop-coefficients)).
- After 7 days without water (water by turns), it asks for only **49 %** of what the crop used since the last turn: about half. After 4 days, 70 %; after 2, 86 %. In the simulation, nearly all plots (94 %) went thirsty at some point with 7 days ([details](docs/water-turns.md)).

**Also:**
- In a simulated season it gave 16.5 % more water than the crop used (14.9 % drained below the roots), with 0.6 thirsty days on average and a few far worse cases ([details](docs/season-test.md)).
- The daily amount is close to a simple multiplication ([details](docs/dose-comparison.md)).
- The weather forecast alone can put it off by about 30 % ([details](DATA.md#how-far-the-cards-figure-may-be-off)).
- Frost warnings stay off. In the final test, on 15 CEAZA-Met stations (ceazamet.cl) nobody had looked at, winters 2024 to 2026, the calculation (night physics plus a statistical fit) caught 124 of 217 frost nights, against 112 for the best simple method. It would still miss about 4 in 10, and 7 in 10 warnings would be false ([details](docs/frost-holdout.md)).

## What it does NOT do

- **It does not consider salt** in water or soil ([details](docs/saline-water.md)).
- It gives no frost warnings.
- It does not handle water by turns.
- It does not ask how much shade your orchard casts: young or open orchards get too much.
- It does not measure your drippers or soil, and does not replace an irrigation adviser.

## How to help

- Try it on a short row and tell us how it went, without names or exact location.
- Does a figure look dangerous? [Tell us](SECURITY.md).
- Do you code or know irrigation? See [CONTRIBUTING.md](CONTRIBUTING.md) and the [first tasks](docs/first-tasks.md).

## Run it

You need stable Rust (with `wasm32-unknown-unknown`) and Node.js 22:

```sh
cd web
npm ci
npm run dev
```

All checks: `./ci.sh` (also needs Python 3 and Chromium).

## License

[MIT](LICENSE). Copyright (c) 2026 Pablo Figueroa Álvarez. Data and attributions: [DATA.md](DATA.md) and [THIRD_PARTY.md](THIRD_PARTY.md).
