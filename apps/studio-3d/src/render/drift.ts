export function driftScore(before: number[], after: number[]): { score: number; drifted: boolean } {
  const count = Math.min(before.length, after.length);
  if (!count) return { score: 0, drifted: false };
  let sum = 0;
  for (let i = 0; i < count; i += 1) sum += Math.abs(before[i] - after[i]);
  const score = sum / count;
  return { score, drifted: score > 0.35 };
}
