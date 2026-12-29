/** Opacity of the cold wash for an air temperature: none at 8 °C, full at -4 °C. */
export function coldness(tair: number): number {
  return Math.max(0, Math.min(1, (8 - tair) / 12));
}
