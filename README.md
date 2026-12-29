# riegocero

[![ci](https://github.com/pabloalvarez99/riegocero/actions/workflows/ci.yml/badge.svg)](https://github.com/pabloalvarez99/riegocero/actions/workflows/ci.yml)

*Read in English below, or [léelo en español simple](README.es.md).*

How much to water today, without buying sensors.

> **Status: early development. Nobody has tested this card in a real orchard yet.** Nothing here is an official forecast or warning. Before trusting more than a few plants, test it on one short row with its own valve: [two-week field trial](docs/field-trial.md) ([en español](docs/prueba-en-campo.md)).
>
> **Frost warnings are turned off.** For weather warnings, frost alerts, and emergencies in Chile, the official source rules: **[Dirección Meteorológica de Chile](https://www.meteochile.gob.cl/)**.

<p align="center">
  <img src="docs/card.png" alt="Real riegocero irrigation card on a phone screen: 1 run of 133 minutes, +/-30% forecast error warning, saline-water notice, USDA NRCS hand-feel soil moisture check, and Open-Meteo attribution" width="340">
</p>

## What problem it solves

Small growers rarely own soil-moisture sensors or an on-farm weather station. Every day brings a concrete question: how many minutes to open the drip valve today so the crop does not suffer water stress and water does not drain below the roots.

**riegocero** gives one printable, offline-capable card on an inexpensive phone — with zero accounts, cookies, or tracking — stating today's run time, splitting the dose into pulses when one run would exceed what the wetted soil holds, naming its error margin and assumptions, and showing how to check the root zone by hand before following the number.

## How to use it in three steps

1. **Enter your comuna, crop, and dripper layout** under *Your figure for today* (nothing to draw; covers all 345 mainland and island comunas of Chile, [DATA.md](DATA.md#comunas)). Inside the bundled Talhuén valley window (Ovalle), you can also draw your parcel corners on the elevation map.
2. **Read today's card and answer honestly tomorrow** when it asks *Did you water yesterday as told?* (*Yes*, *Less*, or *Did not water*). Your answers stay on your phone; Open-Meteo only receives a coarse position rounded to `0.1°` (about 11 km).
3. **Dig to root depth and run the hand-feel soil ball check** printed right on the card ([DATA.md](DATA.md#soil-moisture-check-every-card)). If the soil ball crumbles or breaks weak, water regardless of what the card says; for a first trial, run it on 10 to 20 plants alongside an unchanged control row ([docs/field-trial.md](docs/field-trial.md)).

## Run and check with one command

Requires stable Rust (`edition = "2024"`, `rustfmt`, `clippy`, target `wasm32-unknown-unknown`), Node.js 22, Python 3, and headless Chromium (for browser safety checks):

```sh
./ci.sh                       # every Rust, WASM, licence, unit, and browser safety check
cd web && npm ci && npm run dev
```

In the local dev server only (`127.0.0.1:5173/?demo`), `?demo` loads a clearly marked synthetic fixture to work on canvas drawing; production builds never ship invented figures.

## How reliable it is (good and bad results, measured)

Every figure below comes from a script in this repository and is documented in `docs/` and `DATA.md`. **None of them come from watering a real field with this tool.**

- **Day-ahead forecast error on `ET0` (`±30%` from weather alone):** comparing reference evapotranspiration from the day-ahead Open-Meteo forecast against the same FAO-56 equation on station readings across `6,235` station-days at six Limarí stations (2024–2026) gives a mean absolute difference of `0.54 mm/day`, with 80% of days between `0.71` and `1.22` times the forecast ([DATA.md](DATA.md#how-far-the-cards-figure-may-be-off)). Canopy shade, soil texture, real emitter flow, and rain add further error. Given full station observations, our `ET0` matches CEAZA-Met's own figure to `0.08 mm/day` across `10,408` station-days, and missing-sensor stand-in intervals cover the full-data value on `82%` to `95%` of held-out days ([DATA.md](DATA.md#measured-water-on-station-days)).
- **Beside 7 published Chilean orchard trials (4 fit within 15%, 3 ask for 29% to 76% more water):** running the engine day by day on historical archive weather with zero post-hoc tuning ([docs/trials-comparison.md](docs/trials-comparison.md)), season totals match applied drip water within `15%` in **4 of 7 orchards** (two mandarin and two avocado orchards in Limarí, ratios `0.93` to `1.15`), and **overshoot applied water by `29%` to `76%` in the other 3** (`+29%` Camarico mandarin, `+62%` Tabalí avocado, `+76%` Santa María table grape). Against INIA's monthly adult-avocado schedule near Quillota, the annual total is `5%` apart, but **from February to May the card gives `19%` to `32%` less water** (`0.6` to `1.0 mm/day` less, [docs/trials-comparison.md](docs/trials-comparison.md#by-month-avocado-near-quillota)). Because the card does not ask for canopy cover, **a dense overhead trellis can need `15%` to `20%` more than stated**, while a young or open orchard receives too much ([DATA.md](DATA.md#crop-coefficients), [docs/trials-comparison.md](docs/trials-comparison.md#where-it-fits-and-where-it-does-not)).
- **Against the simple `ET0 × Kc` multiplication (daily volume does not beat it):** on 780 ordinary daily cases, our daily dose has a median ratio of `1.03` over simple `ET0 × Kc` (`0.86` to `1.28`, 5th–95th percentile `0.86` to `1.18`, [docs/dose-comparison.md](docs/dose-comparison.md#where-we-do-not-win)). **After a week without water we replace little** (median `0.15` of seven days' demand), capping the day at what fits in the wet bulb rather than refilling the whole deficit at once. Where our own soil model differs usefully is splitting doses that exceed wet-bulb capacity into pulses (`22%` of cases, where one continuous run would drain `51%` of the water) and warning when equipment cannot supply the day's demand within 24 hours (`2%` of cases, [docs/dose-comparison.md](docs/dose-comparison.md#where-we-differ-usefully-according-to-our-own-soil-model)).
- **Self-correction over 14 days with biased forecasts and false rain:** across `77,376` simulated parcels ([docs/self-correction.md](docs/self-correction.md)), when the forecast runs `30%` low every day, parcels stressed from day 4 drop from `79%` to `17%` — yet **`37%` still experience stress at some point over the 14 days** (`58%` if watering is also skipped every fourth day). When forecast rain never falls and the soil started full that morning, waiting causes **more than `5%` water loss on `20%` of parcels** the next day versus `0%` for a reference card ([docs/self-correction.md](docs/self-correction.md#water-lost-when-it-rains-or-is-said-to)).
- **Why frost warnings are off:** across `11,631` winter nights at 27 stations (May–September 2024–2026, `142` frost nights below `0 °C`, out-of-station and out-of-winter cross-validation), our terrain-drainage model catches more frosts (`87` of `142` at `5%` false-alarm rate, MAE `2.54 K`) than moving the forecast to station elevation (`65` of `142`, MAE `3.10 K`) or hourly bias correction (`66` of `142`, MAE `2.88 K`), **but it still misses about 4 in 10 frosts and 7 in 8 warnings are false alarms** (`13%` precision, [docs/frost-simple.md](docs/frost-simple.md)). Fixing four real physics omissions (sunshine, 48 h soil warm-up, daytime convection, 2 m wind reduction) improved dusk soil correlation (`0.41` to `0.55`) **without improving frost detection** (uncalibrated frost-night bias worsened from `+2.36 K` to `+2.92 K`, [docs/frost-cold-bias.md](docs/frost-cold-bias.md)). A separate 17-station holdout remains unopened ([docs/frost-final-test.md](docs/frost-final-test.md)).
- **Throughput and scale limits:** in Node's WebAssembly runtime on one busy desktop thread, `riegocero-bindings` computes `100,000` single-day irrigation cards per second (`1.0 s` for `100,000` parcels; roughly 15× fewer with a 14-day history). Native 16-hour valley frost drainage uses only `3` to `9 MiB` of RAM, **but compute time scales slightly faster than `N³`**, taking `30 s` at `200 × 200` cells (`100 m`) and `155 s` at `300 × 300` cells ([docs/scale.md](docs/scale.md)).

## What it does NOT do

- **Does not forecast or warn of frost.** Frost alerts are disabled; the replayed Talhuén night only illustrates cold-air pooling depth without temperatures or warnings ([docs/frost-simple.md](docs/frost-simple.md)).
- **Does not account for saline water or soil salinity.** Brackish well water (common around Copiapó and Huasco) needs extra leaching water or harms salt-sensitive crops like avocado ([docs/saline-water.md](docs/saline-water.md)).
- **Does not measure canopy shade, clogged emitters, or water-shortage cuts.** Under water scarcity it keeps the full requirement and only cites published INIA trial notes on sensitive growth stages ([docs/short-water.md](docs/short-water.md)).
- **Quick comuna setup covers drip irrigation only** and queries the weather of the comuna's main town, which can differ from an orchard higher up the valley or nearer the coast. Sprinklers, micro-sprinklers, and furrow are currently available only when drawing a plot inside the Talhuén valley window.
- **Does not replace checking the soil by hand or consulting an irrigation adviser**, and has zero field validation in real orchards so far ([docs/field-trial.md](docs/field-trial.md)).

## Layout

| Path | What |
| --- | --- |
| `crates/water` | Pure-Rust FAO-56 Penman-Monteith `ET0`, Chilean/CNR crop coefficients, drip pulses, zero dependencies |
| `crates/frost` | Nocturnal soil conduction, surface energy balance, and shallow cold-air drainage over terrain |
| `crates/soil` | 1D mixed-form Richards equation solver (`crates/soil/tests/richards.rs`; not wired to the web card) |
| `crates/satellite` | Parcel clear-sky fraction and NDVI from Sentinel-2 L2A COGs via HTTP range reads (`crates/terreno`) |
| `crates/advice` | Piecewise-linear irrigation decision under uncertainty (stub on `main`, awaiting calibrated inputs) |
| `crates/bindings` | Zero-dependency WebAssembly flat-array FFI (`no wasm-bindgen`), bit-identical to native Rust |
| `web/` | Static Vite + strict TypeScript page (zero runtime JS dependencies, Web Worker + WASM, offline SW) |
| `docs/` | Empirical evaluations, failure modes, field-trial sheets, and scaling measurements |

## How to help

- **Run a safe 14-day single-row check** ([docs/field-trial.md](docs/field-trial.md) / [docs/prueba-en-campo.md](docs/prueba-en-campo.md)) and report anonymised minutes and hand-feel soil observations (no names or exact farm coordinates).
- **Report a dangerous irrigation figure, bad crop/soil parameter, or bug** via the GitHub issue templates — or privately via GitHub's *Security → Report a vulnerability* tab if a live bug could harm a grower's crop ([SECURITY.md](SECURITY.md)).
- **Contribute code, tests, or published agronomic data:** read [CONTRIBUTING.md](CONTRIBUTING.md), [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md), and pick one of the starter tasks in [docs/first-tasks.md](docs/first-tasks.md).

## License

MIT. See [LICENSE](LICENSE). Data licences, required attributions (including Copernicus DEM Article 6 notices), and generated dependency manifests are in [DATA.md](DATA.md) and [THIRD_PARTY.md](THIRD_PARTY.md).
