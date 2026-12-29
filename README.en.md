# riegocero

*[Léelo en español](README.md)*

How long to run the drip irrigation today, without buying sensors.

> **Nobody has tested this card in a real orchard yet.** Try it on one short row first ([two-week trial](docs/field-trial.md)).
> **Frost warnings are turned off.** For frost and emergencies, use the official source: [Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/).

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

**Also:**
- The daily amount is close to a simple multiplication ([details](docs/dose-comparison.md)).
- The weather forecast alone can put it off by about 30 % ([details](DATA.md#how-far-the-cards-figure-may-be-off)).
- Frost warnings stay off because the model misses about 4 in 10 frosts and 7 in 8 alarms would be false ([details](docs/frost-simple.md)).

## What it does NOT do

- **It does not consider salt** in water or soil ([details](docs/saline-water.md)).
- It gives no frost warnings.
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

All checks: `./ci.sh`.

## License

[MIT](LICENSE). Copyright (c) 2026 Pablo Figueroa Álvarez. Data and attributions: [DATA.md](DATA.md) and [THIRD_PARTY.md](THIRD_PARTY.md).
