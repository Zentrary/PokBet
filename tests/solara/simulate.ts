/** Diagnostic only. No assertion or certified RTP claim is derived from a finite sample. */
import { generateSession } from "../../src/lib/solara";
const count = Number(process.argv[2] ?? 100000);
if (!Number.isInteger(count) || count < 1 || count > 2000000)
  throw new Error("Sample count must be 1–2,000,000");
let seed = 20261208;
const rng = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) / 2 ** 32;
};
let paid = 0,
  hits = 0,
  bonus = 0,
  max = 0,
  capped = 0;
for (let i = 0; i < count; i++) {
  const session = generateSession(rng);
  paid += session.pay;
  hits += Number(session.pay > 0);
  bonus += Number(session.awardedFreeSpins > 0);
  max = Math.max(max, session.pay);
  capped += Number(session.capped);
}
console.log(
  JSON.stringify(
    {
      sample: count,
      seed: 20261208,
      observedReturn: paid / count,
      hitRate: hits / count,
      bonusRate: bonus / count,
      maxWinInBets: max,
      cappedRounds: capped,
      note: "Demo diagnostic; not a certified RTP or fairness assessment.",
    },
    null,
    2,
  ),
);
