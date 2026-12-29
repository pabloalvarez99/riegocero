# Can a simple veto cut the frost false alarms? No

About 7 in 10 of the frost warnings that passed the [sealed test](frost-holdout.md) are followed by no frost. They are
not switched on. `scripts/frost_veto.py` asks whether one simple rule can remove some of them without losing a frost.

**Rule, committed on its own before the first run.** A veto may only remove warnings. One variable at a time: dew
point, cloud, wind, forecast minimum, terrain height, or the station's own past forecast error. Each threshold comes
from the frost nights caught in winters 2024 and 2025, plus a margin, and only the veto removing most false alarms there
is judged, on winter 2026. It is discarded if it loses one frost night that would be warned today, or removes less than
15 % of the false alarms.

| Winter 2026 | 15 stations of the sealed test | 27 development stations |
|---|---|---|
| Frost nights / caught | 70 / 25 | 48 / 24 |
| False alarms | 78 | 161 |
| Chosen veto (forecast minimum): false alarms removed | 1 | 9 |
| Chosen veto: frost nights lost | 1 | 1 |

**Discarded**: it removes 10 of 239 false alarms (4 %) and loses 2 of the 49 frost nights caught. Among the others,
which this run could not adopt, wind removed 7 of 239 and lost none; dew point, cloud, height and station history
removed none, because the frosts caught in 2024-2025 are spread over too wide a range of them.

**Limits.** One region and its neighbours, May to September, three winters, weather stations and no orchard.
Combinations of variables were not tried. **The sealed stations had already been used once**, to judge the warnings, so
they are no longer unseen. The warning threshold was fixed on 2024-2025 and in 2026 caught a smaller share of the
frosts than in the sealed test.
