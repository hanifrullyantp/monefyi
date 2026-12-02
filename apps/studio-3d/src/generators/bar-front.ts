/** Centers of vertical WPC slats across a front opening, mm, origin at mid-width. */
export function wpcSlatCenters(openingMm: number, slatMm = 28, gapMm = 22): number[] {
  if (openingMm < slatMm) return [0];
  const count = Math.max(1, Math.floor((openingMm + gapMm) / (slatMm + gapMm)));
  const total = count * slatMm + (count - 1) * gapMm;
  const start = -total / 2 + slatMm / 2;
  const pitch = slatMm + gapMm;
  return Array.from({ length: count }, (_, i) => start + i * pitch);
}
