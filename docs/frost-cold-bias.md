# Why the frost calculation ran too cold, and what fixing it did

Measured on the 27 development stations, winters 2024-2026. Nothing below was fitted to them.

## Four causes, each with a case of known answer

| Part | Known answer it is tested against | What we found |
|---|---|---|
| Cold air running downhill | Ritter, Stoker, paraboloid and incline solutions (`tests/drainage.rs`) | Gives the depth of the cold air, not a temperature: it cannot make the figure colder. |
| Soil | Constant heat flux and a daily cycle into deep ground (Carslaw and Jaeger, `conduction.rs`) | The ground started at the air temperature; measured, it is 2.4 K warmer at dusk. **A cause.** |
| Wind | Ground that stores nothing under a strong wind (`surface.rs`) | 10 m wind was used as 2 m wind. That error ran the other way: too warm. |
| Clouds and sky | Brutsaert's clear sky by hand, and the overcast limit (`surface.rs`) | Matches. Not a cause. |

Sunshine, which was not on the list, was missing altogether: 45 % of the modelled minima fell after
07:00, when the sun is already up. **A cause.**

## What was changed

- Day-ahead forecast sunshine, with the albedo of FAO-56 reference grass (0.23).
- The soil lives through the 48 hours of forecast before dusk.
- Convection over sunlit ground (Louis 1979), without which the new warm-up overheated the soil by
  4.5 K.
- 10 m wind brought to 2 m with FAO-56 equation 47.

## What it did

Physics alone, before any statistical correction (forecast minimum less the ground cooling):

| | Before | After |
|---|---|---|
| Bias of the night minimum, all nights | -0.39 K | +0.04 K |
| Bias on frost nights | +2.36 K | +2.92 K |
| Frosts below zero caught / false alarms | 47 / 299 | 34 / 248 |
| Median strongest ground cooling | 3.6 K | 1.5 K |
| Soil at 10 cm at dusk, bias / mean error | -2.4 / 3.5 K | +2.7 / 3.6 K |
| Soil at 10 cm, correlation across nights | 0.41 | 0.55 |

After the fitted correction: 86 to 87 frosts caught of 142 at 5 % false alarms; error 2.54 K both.
"Before" counts 11,793 nights, "after" 11,631 (the first nights of each season lack two days of
forecast).

**So the omissions were real and are fixed, but they did not buy better frost forecasts.** The soil is
now as wrong as before, on the warm side, though it follows the measured nights better. On frost
nights the physics alone is worse than it was: the old cold start was hiding part of the error.

## What is left

The station is colder than the forecast by 1.4 K at every hour from dusk, before any night cooling can
act; by 2.8 K on low ground, while high ground is 1.7 K warmer. That is the forecast missing the
terrain, and the fit, not the energy balance, is what takes it out. The model also has no evaporation
by day and uses one soil for every station; neither is adjusted here, to avoid tuning to these data.
