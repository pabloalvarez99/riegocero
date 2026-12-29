// Notes how many tests a part passed, for scripts/gate.py check. Nothing to note outside ci.sh.
import { appendFileSync } from "node:fs";

export function note(part, count) {
  if (process.env.GATE_REPORT) appendFileSync(process.env.GATE_REPORT, `${part}\t${count}\n`);
}
