# Salt in the water

**The card does not account for it.** Wells around Copiapó and Huasco are often saline, and salty
water needs more of it, to push the salts below the roots. What follows is a proposal, not built.

## Method (FAO)

[FAO Irrigation and Drainage Paper 29](https://www.fao.org/4/t0234e/T0234E03.htm), equation 9
(Rhoades):

    LR = ECw / (5 ECe - ECw)

`ECw` is the conductivity of the irrigation water and `ECe` the soil salinity the crop stands, both
in dS/m; `LR` is the share of the water that must pass below the roots. The water to apply is
`crop use / (1 - LR)`. FAO's `ECe` for no loss of yield (table 4):

| Crop in the card | ECe, dS/m | Water without loss, ECw |
|---|---|---|
| Grape | 1.5 | 1.0 |
| Almond, plum | 1.5 | 1.0 |
| Apricot | 1.6 | 1.1 |
| Orange, peach | 1.7 | 1.1 |

Table 4 gives no figure for avocado, walnut, cherry, apple, pear, olive, lemon, kiwi or blueberry.
Avocado is classed as sensitive: for it the card should only warn.

## Proposal

1. Ask for the water's conductivity, from a laboratory or a meter. Without it, only the warning.
2. Drip already passes about 10% below the roots (efficiency 0.90). Use
   `gross = net / min(0.90, 1 - LR)`, so that the two are not added twice.
3. Table grapes: water of 1.0 dS/m asks 7% more than the card; 2.0 dS/m, 41% more.
4. With `LR` above 0.25, or a crop not in the table, give no figure for the salt: say that this
   water needs advice.

## What this leaves out

- FAO states the equation for surface irrigation. Under drip, salt gathers at the edge of the wet
  bulb, and a rain can push it back into the roots.
- Boron, chloride and sodium damage by themselves, common in these valleys; see the same paper.
- Where little rain falls, leaching has to be done on purpose and drainage must allow it.
- None of this has been checked in a field.
