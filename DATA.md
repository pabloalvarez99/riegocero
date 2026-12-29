# Data

Checked on 2026-12-28. Raw downloads are not committed: the scripts fetch them again into
`data/` (ignored by git), or into `$RIEGOCERO_DATA`.

## Sources

| What | Source | Licence | In the repository |
|---|---|---|---|
| Elevation, 30 m | [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | [Copernicus DEM licence](https://spacedata.copernicus.eu/collections/copernicus-digital-elevation-model): free, derivatives allowed with attribution | Small crops |
| Weather forecast, current and archived | [Open-Meteo](https://open-meteo.com/en/licence) | CC BY 4.0; the free API is for non-commercial use | Values of the replayed night |
| Station observations | [CEAZA-Met](https://www.ceazamet.cl) | None published. The service only refers to the site for conditions of use | No raw values; our own error statistics only |
| Satellite images | [Sentinel-2 L2A COGs on AWS](https://registry.opendata.aws/sentinel-2-l2a-cogs/) | [Copernicus Sentinel terms](https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice): free and open with attribution | No pixels; read on demand |
| Soil texture | [SoilGrids](https://soilgrids.org) | CC BY 4.0 | Nothing; not used (see below) |
| Crop and irrigation parameters | [FAO Irrigation and Drainage Paper 56](https://www.fao.org/4/x0490e/x0490e00.htm) | FAO publication; individual values cited | Numbers in `crates/water` |

## Files in the repository

| File | What it holds | Origin | Date | Licence and redistribution | Attribution |
|---|---|---|---|---|---|
| `web/public/data/talhuen/dem.bin` | Terrain heights around Talhuén, 60 m cells | Cropped and averaged from Copernicus DEM GLO-30 by `scripts/make_scene.py` | 2026-12-28 | Copernicus DEM licence; adaptation and redistribution allowed with the texts below | Copernicus, below |
| `web/public/data/talhuen/scene.json` | Night of 2026-06-29: day-ahead forecast, example parcel; no station name, position or reading | Open-Meteo previous runs; CEAZA-Met station list; written by `scripts/make_scene.py` | 2026-12-28 | Forecast values: CC BY 4.0. CEAZA-Met is credited as the network the calculation was tested against; it publishes no data licence | Open-Meteo; CEAZA-Met |
| `crates/water/tests/fao56.rs` | Worked examples of FAO-56, and one day of forecast values for Talhuén | FAO Irrigation and Drainage Paper 56; Open-Meteo | 2026-12-28 | Numbers cited from an FAO publication; forecast values CC BY 4.0 | FAO; Open-Meteo |
| `crates/water/src/crop.rs`, `plan.rs` | Crop coefficients, root depths, soil water, irrigation efficiencies | FAO-56 tables 12, 19, 20 and 22; efficiency sources below | 2026-12-28 | Individual values cited from the publications | FAO and the sources below |
| `crates/bindings/tests/water.golden` | Bits of one result of our engine for an invented input | This project | 2026-12-28 | MIT, as the code | None |
| `web/src/dev/fixture.ts` | An invented night, labelled as such on screen | This project | 2026-12-28 | MIT, as the code | None |
| `crates/terreno/crates/cog/tests/data/*.tif` | Synthetic rasters to test the reader | `crates/terreno/scripts/make_fixtures.py` | 2026-12-28 | MIT, as the code | None |

No station observation is committed.

## Required attributions

- "Weather data by Open-Meteo.com" (CC BY 4.0).
- "Station: CEAZA-Met (ceazamet.cl)", wherever a station is named.
- Copernicus DEM, article 6 of its licence. Anything published from it carries both texts:

> produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus
> Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European
> Union and ESA; all rights reserved

> The organisations in charge of the Copernicus programme by law or by
> delegation do not incur any liability for any use of the Copernicus
> WorldDEM-30

## Hand test for soil texture

The three outcomes in the page's hand test (`web/src/handfeel.ts`) follow the "texture by feel"
procedure of S. J. Thien (J. Agronomic Education 8, 1979), as taught by USDA NRCS. The words and
drawings are our own; no data file is redistributed.

## Crop coefficients

Initial and end values, rooting depth and depletion come from FAO-56 (tables 12 and 22). The
mid-season value, which sets the water of the summer, is taken as follows.

| Crop | Used | Source |
|---|---|---|
| Avocado | 0.75 (0.65 June to October), not corrected for the weather | [INIA, Ferreyra and Sellés](http://avocadosource.com/Journals/INIA/INIA_Palta_FERREYRA_PAPER.pdf), Serie Actas INIA 41, adult orchards of Quillota and La Ligua |
| Every other crop listed by the CNR | FAO-56, corrected for the day, then kept within the CNR range | [Rango de valores de Kc, concursos Ley 18.450](https://www.cnr.gob.cl/?mdocs-file=7846), Comisión Nacional de Riego |
| Lettuce, beans, onion, squash, zucchini | FAO-56 | No CNR value; [crop candidates](docs/crop-candidates.md) |

The CNR ranges are what it accepts in irrigation designs, not measurements. For table grapes the
floor of 1.00 agrees with INIA's figure for December (Sellés and Ferreyra, *Criterios para
controlar el riego en uva de mesa*), which reaches 1.15 in January; INIA's measurements in
Aconcagua ([Villagra et al. 2014](https://doi.org/10.4067/S0718-58392014000200013),
Kc = 0.012 × intercepted radiation % − 0.1029) reach 1.2 on a full overhead trellis. The card does
not ask for the canopy, so a very dense orchard can need 15 to 20% more than it says.
No mid-season figure measured in Chile was found for walnut, olive or cherry.

## Wind in calm air

The wind at 2 m is never taken as less than 0.5 m/s in the reference evapotranspiration, measured
or forecast: [FAO-56 chapter 3](https://www.fao.org/4/x0490e/x0490e07.htm) says it "should be
limited to about u2 ≥ 0.5 m/s", because still warm air still carries vapour away.

## Soil map

`web/public/soil/`: texture class at 30 to 60 cm, about 300 m cells, Copiapó to Curicó,
written by `scripts/make_soil.py` from CLSoilMaps (Dinamarca, Galleguillos, Seguel and Faúndez
Urbina), [doi:10.5281/zenodo.7464210](https://doi.org/10.5281/zenodo.7464210), CC BY 4.0,
downloaded 2026-12-29. Changes: cut to the region, resampled by majority, stored as raw bytes.

The page only **proposes** a soil from it; the farmer confirms by hand, and until then the card
treats the soil as unknown. Its authors report R² of 0.50 to 0.76 for clay, most farm land in
these valleys reads as loam or clay loam, built-up areas have no value, and nothing here checks
it against a soil pit.

## Trial comparison

`scripts/compare_trials.ts` downloads daily weather from the [Open-Meteo archive](https://open-meteo.com/en/docs/historical-weather-api)
(CC BY 4.0) into `data/trials/`, not committed. Trial figures in `docs/trials-comparison.md` are
individual numbers quoted from the publications named there.

## Comunas

`web/public/data/comunas.json`: the 345 mainland and island comunas of Chile (the Antarctic one
is left out) with the position and height of their main town, written by `scripts/make_comunas.py`
from the GeoNames dump of 2026-12-29 (https://download.geonames.org/export/dump/), CC BY 4.0,
redistributable with attribution. The page credits it.

## What was found

- **Stations.** CEAZA-Met covers the Coquimbo region with hourly temperature, humidity, wind,
  solar radiation, soil temperature and rain, for many stations since 2012-2013. It is what we
  test against. Until CEAZA authorises redistribution in writing, no observed value is committed.
  The service sends no CORS header, so the page cannot read it from the phone either.
- **Soil.** At the Talhuén station SoilGrids gives 1% to 79% clay (90% interval, 0-5 cm), which
  says nothing about that field. The farmer is asked instead.
- **Satellite freshness.** Over Ovalle the newest scene is from 2026-12-28 (11.5% cloud). A
  filter of "under 10% cloud" would skip it; cloud has to be judged per parcel, with the scene
  classification band.
- **Irrigation efficiency.** Central values:
  - Drip 90 %, micro-sprinkler 85 %, sprinkler 75 %: the table INDAP publishes for law 18.450
    ([guide, table 3](https://www.indap.gob.cl/sites/default/files/2022-06/Formato-Gu%C3%8Da-PRI-OT-2022--Biob%C3%ADo.pdf), p. 7 of the file).
    It has no furrow row.
  - Furrow 45 %: Comisión Nacional de Riego, [bases of contest 10-2025](https://www.cnr.gob.cl/?mdocs-file=25352)
    (Res. Exenta 2468, 2025-04-02), Anexo 3 (water balance for small reservoirs, Atacama to Valparaíso), "Eficiencias":
    flood 30, furrow 45, borders 60, sprinkler 75, tape and drip 90. The same furrow figure stood in the older
    regulation of law 18.450 ([D.S. 397 of 1996, art. 13](https://www.canalmaule.cl/wp-content/uploads/2024/08/Ley-18450-1.pdf),
    p. 18 of the file) and in [INIA Kampenaike, Cartilla 2](https://biblioteca.inia.cl/server/api/core/bitstreams/df20711f-174e-4815-a0e3-a8356786f8a0/content) (1999), p. 8.
    [FAO training manual 4](https://www.fao.org/4/t7202e/t7202e08.htm) gives 60 % for surface irrigation; the Chilean figure rules.
  - Ranges: drip, micro-sprinkler and sprinkler from
    [KSRE MF2243](https://wpcdn.web.wsu.edu/extension/uploads/sites/80/2025/11/efficiencies-and-water-losses-of-irrigation-systems.pdf);
    furrow 40 to 70 % from [INIA, Serie Quilamapu 28](https://biblioteca.inia.cl/server/api/core/bitstreams/384c622b-ba4a-441c-b442-caef8558098b/content), p. 32.
    The figures of the card use the central value only; the ranges are not applied.
- **CEAZA-Met returns at most 24 rows in its default (CSV) answer**, silently. Ask with
  `tipo_resp=json`.
- **Frost in the valley floor can be a short dip.** In some frosty nights at Talhuén the hourly
  mean stays above zero while the minimum within the hour does not. Frost has to be judged on the
  hourly minimum.

## Scripts

- `scripts/fetch_daily.py`: daily station values used to measure `water`.
- `scripts/make_scene.py TLH 2026-06-29 talhuen`: the replay scene in `web/public/data/talhuen`,
  and a copy with observations outside the repository.

## Measured: `water` on station days

`cargo run --release -p riegocero-water --example station_et0 -- data`
(after `scripts/fetch_daily.py`), 10,408 station days, 2022-2026, six Limarí stations.

- Our ET0 minus the one CEAZA-Met computes: mean absolute difference 0.08 mm/day.
- On the three stations not used to set the ranges, the range given for a missing input held the
  full-data value on 82% of days (no radiation), 88% (no wind), 91% (no humidity) and 95%
  (temperature only). The typical error of the central value with temperature only is 0.52 mm/day.
- This measures missing inputs, not the error of the FAO-56 method or of forecast weather.

## How far the card's figure may be off

The card says 30%, PROVISIONAL (`ERROR_PCT` in `crates/water`). It comes from one comparison:
reference evapotranspiration from the day-ahead forecast against the same equation on the station's
readings, 6235 station days, six Limarí stations, 2024-2026. Mean absolute difference 0.54 mm/day;
80% of days between 0.71 and 1.22 times the forecast. It leaves out the crop coefficient, the soil,
the real efficiency and flow of the system, rain, and places outside that valley.

## Past days

The record on the phone uses the last 14 days of the same Open-Meteo answer (`past_days`). That is
the weather model's analysis, not a station reading: closer to what happened than the forecast, but
not the truth. Its error in these valleys has not been measured.

## Sentinel-2 (`crates/satellite`)

- Images and the STAC search send `Access-Control-Allow-Origin: *`, so a page can read them
  directly. Scale and offset differ between processing baselines: take them from the STAC item.
- The reader agrees to the last digit with a separate Python one (own TIFF tiles, own UTM) on
  three fields near Talhuén: `scripts/check_vigour.py` and `--example vigour`.
- Reading one field costs a few megabytes per date, because the files are tiled in blocks of
  1024 pixels (about 10 km). Too much for every visit on a poor signal.
- `crates/terreno` is a subtree of the `terreno` repository at commit `18013863883981d8fc12932fd14db7363d6e4cfa`.

## Soil moisture check (every card)

`web/src/soilcheck.ts`, from "Estimating Soil Moisture by Feel and Appearance", USDA NRCS, revised
8/01, copy at Texas A&M AgriLife
(https://nutrientmanagement.tamu.edu/wp-content/uploads/sites/25/legacy-files/content/tools/estimatingsoilmoisture.pdf),
read 2026-12-29. Wording and drawings are ours; no image is copied.

| Texture group in the table | 25-50 % available (time to irrigate) | What the card asks before "it has water" (row) |
|---|---|---|
| Fine sand, loamy fine sand | very weak ball | wet outline of the ball on the palm (100 %) |
| Sandy loam, fine sandy loam | weak ball, no water staining | firm ball, wet outline on the hand (75-100 %) |
| Sandy clay loam, loam, silt loam | weak ball, rough, no staining | firm ball, soil-water coating, ribbon (75-100 %) |
| Clay, clay loam, silty clay loam | weak ball, no water stains | firm ball, medium to heavy coating, ribbons easily (75-100 %) |

The table's "fine sand" stands here for any sand. The 50-75 % row is read as time to water too,
which errs towards more water.

## Satellite photo behind the drawing (`web/src/tiles.ts`)

EOxCloudless 2016, layer `s2cloudless_3857` of `tiles.maps.eox.at`, licence CC BY 4.0, read
2026-12-29 in the service's WMTS capabilities and at https://cloudless.eox.at/documentation/faq,
which allows commercial use of the 2016 layer and its free endpoint for reasonable traffic, with no
guarantee of service. **Mosaics from 2018 on are CC BY-NC-SA and must not be used here.** Required
credit, shown with the map: "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains
modified Copernicus Sentinel data 2016)". Nothing is redistributed: the images are asked for only
after a tap, since the request tells EOX which area is looked at.
