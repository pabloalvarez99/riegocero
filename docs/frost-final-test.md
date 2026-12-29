# The frost test nobody has looked at

What has been seen can be used to correct the method, not to prove it. All 27 stations of the Limarí
and Elqui area, winters 2024-2026, have been seen: they are the development set.

**Kept apart:** twelve CEAZA-Met stations in other valleys (Choapa, Huasco, north of La Serena):
TIL, MARPCH, CACH, 5, CHILL, CAN, INILLA, MIN, CHHT, INIA220, INIA221, INIA65. When this was written
none of their temperatures or forecasts had been downloaded; only their name, position, height and
dates in the station list had been read. They were chosen by those alone: every station north of
33° S outside the development box, below 2000 m, reporting since before May 2025 and still in
December 2026.

**The rule** is `scripts/final_test.py`, committed before the data were downloaded:

- Methods: ours (`+ both`), the forecast corrected by its usual error for each hour, and the forecast
  moved to the station's height with the standard lapse rate. Whatever is fitted is fitted on the
  development stations of other winters only.
- Same false alarms for all (5 % of frost-free nights). Ours passes only if it catches more frosts
  than both rivals and the whole 95 % interval of each difference is above zero.
- Fewer than 30 frost nights: inconclusive.
- Also reported: what a threshold fixed beforehand on the development stations does here.
- Opened once. The script writes `frost-final-test-opened.md` with the commit and the reason, and
  refuses to run again. The fingerprints of the files are in `frost-final-test.sha256`.

Passing would not switch warnings on by itself: that is a separate decision.

The seal is a convention, not a lock: the files are on disk and the script is what refuses.
