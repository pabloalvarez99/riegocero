---
name: timeouts-fail
description: Write waits that fail instead of passing or hanging. Use when a check waits for a browser, a server, a page state or a job.
---

# A wait that runs out is a failure

"It did not happen in time" is never "it is fine".

## Watch for, in this repository

- `run` in `web/scripts/safety.mjs` throws when the script in the page throws.
  Do not catch that to carry on: a check for something wrong would then find
  nothing. The same file breaks a script on purpose before measuring anything.
- A new browser is on `about:blank`, which has no storage: open the page before
  touching `localStorage`.
- `until` in the same file throws after 30 s and names what never showed and the
  last error. A script that fails while the page loads is "not yet". Keep that.
- Start a browser with `launch` and close it with `finished`
  (`web/scripts/cleanup.mjs`): however the script ends, the browser goes with it.
  Only SIGKILL of the script cannot be covered. Cleaning up never changes a
  result.

## Always

- A fixed `sleep` passes or fails by the speed of the machine. Wait for a
  condition.
- Wait for something only the finished page has: a title is there from the
  start.
- A check for something **absent** passes on a page that never loaded. First
  wait for what proves it did.
- Try your wait once with a condition that never comes true: it must turn red.

## When one times out

Find out what it was waiting for before raising the limit. Do not rerun until
it passes: a check that answers differently on the same commit is a defect to
report. The job limit in `.github/workflows/gate.yml` is the last net, not the
test.
