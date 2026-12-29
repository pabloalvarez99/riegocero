// Water by turns: how many days of each round the crop goes thirsty even if the root zone is
// filled on the turn. The soil and the use are the card's; nothing is measured on the farm.
import type { Irrigation } from "./water.ts";

/**
 * «Cerca de X días»: of the `everyDays` from one turn to the next, those a full root zone does not
 * cover. 0 when it lasts the round. An average soil of the class (a poorer one has more); the poorest when the soil is not known.
 */
export function thirstyDays(everyDays: number, card: Pick<Irrigation, "holds_days">): number {
  if (!Number.isInteger(everyDays) || everyDays < 1 || everyDays > 60) throw new Error("turns: every how many days?");
  if (!(card.holds_days > 0)) return 0;
  return Math.max(0, Math.round(everyDays - card.holds_days));
}
