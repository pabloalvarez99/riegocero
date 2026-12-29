---
name: advice-does-not-jump
description: Check a calculation that ends in advice (water this long, today or later). Use when adding or changing a threshold, a fit or a choice between two plans.
---

# Advice must not jump

A small change in an input must not turn the answer around. Nobody measures
their soil or their weather that finely.

*Seen here (fixed in `a8257d0`), in the engine called without a record of past days,
which the page's card never does:* 0.25 °C more turned 24 mm of water into 3.5 mm. A
shortfall that stopped fitting in the soil's store fell back to one day's use.
Today's figure is now continuous in temperature, days, use and rain
(`crates/water/src/plan.rs`), and `todays_water_has_no_steps` in
`crates/water/tests/mutants.rs` holds it. A new threshold has to keep it so.

## Look for

- An `if` that picks between two different amounts or two different answers.
- `min`, `max`, rounding or a category placed **before** the advice.
- "Unknown" replaced by an average: check that it does not advise less water, or
  later, than the worst plausible value.

## Check

1. Pick each input near where the answer changes.
2. Move it in small steps, both directions, and print the advice.
3. It should move gradually, and the way a grower would expect (hotter never
   means a shorter irrigation).
4. If it flips, make the plans meet at the threshold, or say both and why.
5. Keep the case as a test, next to `todays_water_has_no_steps`.

A refusal to print a figure is meant to be a line. Keep it on the safe side.
