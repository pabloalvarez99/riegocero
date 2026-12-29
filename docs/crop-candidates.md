# Are the crops of the page the ones small farmers irrigate? Mostly not

Source: microdata of the VIII Censo Agropecuario y Forestal (INE, year 2020/21), counted by `scripts/census_crops.py`.
59,011 farm units irrigate 12 ha or less; **33,088 of them (56 %) grow no crop the page offers** (some may be covered
by blueberry, which the census does not separate from other berries). No INDAP table of users by crop was found.

| Candidate | Small irrigating units | Copiapó to Curicó | Not reached today | By gravity | Drip or micro |
|---|---|---|---|---|---|
| **Maize, grain and sweet** | 8,205 | 3,275 | 4,488 | 89 % | 7 % |
| **Beans, dry and green** | 5,121 | 1,252 | 2,206 | 80 % | 9 % |
| Pasture and clover | 4,086 | 473 | 2,889 | 82 % | 2 % |
| **Onion** | 3,278 | 985 | 1,465 | 80 % | 14 % |
| **Lettuce** (engine has it, page does not) | 3,136 | 1,112 | 1,823 | 64 % | 26 % |
| **Squash and zucchini** | 2,461 | 969 | 1,161 | 68 % | 27 % |
| Chard and spinach | 2,223 | 615 | 1,436 | 65 % | 19 % |
| Peas and broad beans | 2,201 | 538 | 1,023 | 74 % | 12 % |

**Proposed five: maize, beans, lettuce, onion, squash.** They are the five most grown where the card has been reviewed
(Copiapó to Curicó). Over the whole country pasture would be third instead of squash, but it is mostly in the south and
2 % of it is on drip. The counts overlap: one unit may grow several.

**Before offering them.** Most of these units water by gravity, often by turns, which the card does not work out. For
them the new names are of limited use.

## Values added to the engine (not yet offered by the page)

[FAO-56](https://www.fao.org/4/x0490e/x0490e00.htm): Kc and height from table 12 (pp. 110-111, initial Kc from the
group line), root depth (lower end) and depletion from table 22 (pp. 163-164). Page numbers as printed.

| id | Table 12 row | Kc initial / mid / end | Height, m | Root, m | p |
|---|---|---|---|---|---|
| maize | Maize, field (grain) | 0.30 / 1.20 / 0.60 (1) | 2.0 | 1.0 | 0.55 |
| sweet_corn | Maize, sweet | 0.30 / 1.15 / 1.05 | 1.5 | 0.8 | 0.50 |
| dry_bean | Beans, dry and pulses | 0.40 / 1.15 / 0.35 | 0.4 | 0.6 | 0.45 |
| green_bean | Beans, green | 0.50 / 1.05 / 0.90 | 0.4 | 0.5 | 0.45 |
| onion | Onions, dry | 0.70 / 1.05 / 0.75 | 0.4 | 0.3 | 0.30 |
| lettuce | Lettuce (already there) | 0.70 / 1.00 / 0.95 | 0.3 | 0.3 | 0.30 |
| squash | Pumpkin, winter squash | 0.50 / 1.00 / 0.80 | 0.4 | 1.0 | 0.35 |
| zucchini | Squash, zucchini | 0.50 / 0.95 / 0.75 | 0.3 | 0.6 | 0.50 |

(1) Table 12, note 11: 0.60 for harvest at high grain moisture, 0.35 after complete drying in the field. Nothing says
which is usual here, so the one that asks for more water is used. For grain maize the mid-season value is kept within
the [CNR range](https://www.cnr.gob.cl/?mdocs-file=7846), 1.00 to 1.10. That list says only "Maíz", so it is not
applied to sweet corn. It lists none of the others. No figure measured in Chile was looked for beyond that.

## Left out

- **Home gardens** (14,957 units, the largest group): a mixture, with no coefficient of its own.
- **Raspberry**: 708 small irrigated orchards in the 2023-2025 ODEPA-CIREN fruit survey; strawberry is not separable.
- Chard, coriander and others without a row of their own in table 12.

## Limits

"Small" is 12 ha irrigated, not INDAP's 12 ha of basic irrigation. The census dates from 2020/21. INE merged the largest
units to protect identities, which does not move the small counts much. Greenhouse crops are not counted.
