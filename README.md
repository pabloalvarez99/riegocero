# riegocero

How much to water today. No sensors to buy. Frost timing is being studied and is not offered until it
beats the usual forecast against station data.

**Frost warnings are off.** As of 2026-12-29 the method misses 4 of every 10 frost nights, and 7 of every
8 of its warnings come on nights without frost. These figures are from the station data used to build it
(see the frost comparison), not from a field test.

**Status: early development. Nothing here is a forecast or a warning yet.** In an emergency the official
source rules: [Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/).

## Trying it

Nobody has tried the card in an orchard yet. Do it on one short row first:
[two-week field trial](docs/field-trial.md) ([en español](docs/prueba-en-campo.md)).

## Against the simple method

The usual method is the day's evaporation times a crop coefficient from a table. **Our daily amount is
almost the same:** a median of 1.03 times it, from 0.86 to 1.28, the difference being FAO-56's
correction for wind and humidity and the crop values used in Chile. What we add is how to put it in: in pulses when one run would be more than the
wetted soil holds (22 % of the cases), and a warning when the system cannot give it within a day
(2 %). Those two rest on our own soil model.

**Nothing has been checked in a field yet.** Method, cases and where we do not win:
[docs/dose-comparison.md](docs/dose-comparison.md).

## Layout

| Path | What |
|---|---|
| `crates/frost` | Night cooling and cold air pooling over terrain |
| `crates/water` | FAO-56 reference evapotranspiration and irrigation depth |
| `web/` | Static page: a card, a replayed night, Spanish and English, works offline |

## Develop

```sh
./ci.sh                       # every check, the same file GitHub Actions runs
cd web && npm ci && npm run dev
```

`http://127.0.0.1:5173/?demo` shows invented data, only in the development server, to work on the drawing.

## License

MIT
