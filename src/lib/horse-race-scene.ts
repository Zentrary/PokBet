/** Visual positions only. Ranking must come from the settled round, never from this animation. */
export function racePosition(progress: number, horseIndex: number, rank: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const wave = Math.sin(p * Math.PI) * Math.sin(p * 5 + horseIndex * 1.7) * 2.2;
  return p * 57 + wave - Math.max(0, (p - .73) / .27) * rank * 1.3;
}
