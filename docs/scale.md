# Size against time

Measured 2026-12-29 on one thread of a desktop Intel Core i3-10105F (3.7 GHz) that was busy with other
work (load about 7 on 8 threads), so an idle machine does better. A phone was not measured.

## Irrigation cards

The engine of the page (WebAssembly in Node), every parcel different
(`node --experimental-strip-types scripts/bench_card.ts`):

| Parcels | Time | Per second |
|---|---|---|
| 1,000 | 0.02 s | 43,000 |
| 10,000 | 0.11 s | 92,000 |
| 100,000 | 1.0 s | 100,000 |

This is one call per parcel: today's card without a record. With a record the page also computes the
crop's use of each past day, up to 14 more calls, so expect some 15 times fewer parcels per second.
That figure is an estimate, not a measurement.

## One frost night

A 20 km by 20 km valley, 16 hours, native code
(`cargo run --release -p riegocero-frost --example scale -- N`):

| Cells | Cell size | Time | Peak memory |
|---|---|---|---|
| 50 x 50 | 400 m | 0.4 s | 3 MiB |
| 100 x 100 | 200 m | 3.3 s | 4 MiB |
| 150 x 150 | 133 m | 12 s | 4 MiB |
| 200 x 200 | 100 m | 30 s | 6 MiB |
| 300 x 300 | 67 m | 155 s | 9 MiB |

Memory is not the limit: time is. It grows a little faster than the cube of the cells on a side,
because finer cells also need shorter steps. Frost warnings are off, so no page runs this today.
