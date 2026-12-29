# The card beside water applied in Chilean trials

`scripts/compare_trials.ts`: the engine run day by day with the weather of each place and season
(Open-Meteo archive), drip at 0.90, rain not taken off. **Nothing was adjusted afterwards.** It
compares amounts of water; it does not say which amount the crop needed.

## Season totals

| Orchard | Applied, m3/ha | Card, m3/ha | Card / applied | Shaded ground |
|---|---|---|---|---|
| Mandarin, El Palqui, 2006-09 | 9,481 | 9,629 | 1.02 | 0.69 |
| Mandarin, Chilecito, 2007-09 | 11,116 | 10,316 | 0.93 | 0.49 |
| Mandarin, Camarico, 2007-09 | 8,173 | 10,561 | 1.29 | 0.79 |
| Avocado, Sotaquí, 2006-09 | 11,059 | 12,066 | 1.09 | 0.87 |
| Avocado, Huallillinga, 2007-09 | 10,350 | 11,862 | 1.15 | 0.66 |
| Avocado, Tabalí, 2008-09 | 7,158 | 11,621 | 1.62 | 0.57 |
| Table grape, Santa María, 1998-2000 | 5,428 to 5,438 | 9,543 to 9,597 | 1.76 | not given |

Mandarins and avocados: what the grower applied (treatment T1) on drip, Limarí, from
[INIA Boletín 240](https://biblioteca.inia.cl/handle/20.500.14001/7513) (Osorio and others, 2012,
tables 6 and 28). Cutting that water to 75 or 50%: for mandarins the bulletin reports a varying
loss of yield, larger in the first season; for avocado it lowered yield at Huallillinga and Tabalí
and not at Sotaquí, and the bulletin calls the response unclear and erratic. Table grape: Thompson Seedless on an
overhead trellis, [Sellés and others, Agricultura Técnica 63(2), 2003](https://oes.chileanjar.cl/files/V63I2A07_es.pdf)
(table 2; all three treatments applied the same total, with a crop coefficient of 0.25 to 0.7).

## Where it fits and where it does not

- **Fits, within 15%:** two mandarin orchards and two avocado orchards.
- **Well above:** the Tabalí avocado (+62%), the Camarico mandarin (+29%) and the grape trial
  (+76%).
- **The grape trial is low for Chile.** An INIA survey of 38 table grape orchards
  ([Ferreyra, citrus seminar 2016](https://comitedecitricos.cl/images/seminarios/2016/plataforma-web.pdf))
  found most growers who knew their figure applying 10,000 to 15,000 m3/ha and gives 8,500 as the
  estimated use. The card's 9,500 lies between the two.
- **Our weather runs high.** At the two avocado sites with a station, the bulletin's reference
  evapotranspiration was 1,322 and 1,364 mm a season; ours, from the archive, 1,507 and 1,481
  (14 and 9% more). Much of the excess there comes from that, not from the coefficient.
- **Shade is not asked.** The bulletin multiplies by the share of ground shaded (0.49 to 0.87 in
  these orchards); the card does not. On a young or open orchard it asks for too much.

## By month: avocado near Quillota

No trial found publishes applied water month by month as numbers. This is INIA's worked estimate
for adult avocado trees ([Ferreyra and Sellés](http://avocadosource.com/Journals/INIA/INIA_Palta_FERREYRA_PAPER.pdf),
table 1: average-year ET0 times its Kc), beside the card with 2015-2024 weather. Gross, mm a day.

| Month | INIA | Card | INIA ET0 | Our ET0 |
|---|---|---|---|---|
| January | 5.0 | 4.7 | 5.7 | 5.6 |
| February | 5.2 | 4.2 | 5.9 | 5.1 |
| March | 4.1 | 3.3 | 4.6 | 4.0 |
| April | 2.9 | 2.1 | 3.3 | 2.6 |
| May | 1.9 | 1.3 | 2.1 | 1.6 |
| June | 0.8 | 0.9 | 1.1 | 1.2 |
| July | 0.6 | 0.9 | 0.8 | 1.2 |
| August | 0.8 | 1.3 | 1.1 | 1.8 |
| September | 1.6 | 2.0 | 2.1 | 2.7 |
| October | 2.5 | 2.8 | 3.3 | 3.9 |
| November | 4.1 | 4.3 | 4.6 | 5.2 |
| December | 4.9 | 4.8 | 5.5 | 5.7 |
| **Year, m3/ha** | **10,414** | **9,904** | | |

The year is 5% apart, but February to May the card gives 0.6 to 1.0 mm a day **less** (19 to 32%),
and in late winter more. Here again the difference follows ET0.

## Not covered

No usable trial was found for wine grapes, olive, walnut, cherry, or for Copiapó and Huasco.
The grape trial's weather is a reanalysis from 1998 to 2000, not a station's.
