# riegocero

How much to water today. No sensors to buy. Frost timing is being studied and is not offered until it
beats the usual forecast against station data.

**Status: early development. Nothing here is a forecast or a warning yet.** In an emergency the official
source rules: [Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/).

## Trying it

Nobody has tried the card in an orchard yet. Do it on one short row first:
[two-week field trial](docs/field-trial.md) ([en español](docs/prueba-en-campo.md)).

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
