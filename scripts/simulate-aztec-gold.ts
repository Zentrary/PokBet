/** Reproducible exploratory simulation, not certification. Never accesses a wallet. */
import { playRound } from "../src/lib/slot/engine";
import { initialState, type Variant } from "../src/lib/slot/types";
const count = Math.max(
  100,
  Math.min(1_000_000, Number(process.argv[2]) || 10000),
);
let seed = Number(process.argv[3]) || 0x7abc913;
const rng = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
for (const variant of ["STANDARD", "BONUS_BUY"] as Variant[]) {
  let state = initialState();
  state.balance = 1e14;
  state.config.variant = variant;
  let totalLine = 0;
  let totalBet = 0,
    totalPaid = 0,
    hits = 0,
    completed = 0,
    guard = 0;
  while (
    completed < count ||
    state.freeSpins > 0 ||
    state.respins > 0 ||
    state.bonus !== null
  ) {
    const paid =
      state.freeSpins === 0 && state.respins === 0 && state.bonus === null;
    if (paid) completed++;
    const action =
      state.bonus?.type === "hold"
        ? "respin"
        : state.bonus?.type === "pick"
          ? "pick"
          : state.bonus?.type === "wheel"
            ? "wheel"
            : state.bonus
              ? "climb"
              : "spin";
    const choice =
      state.bonus?.type === "pick"
        ? [0, 1, 2, 3, 4, 5, 6, 7, 8].find(
            (i) => !state.bonus!.picked.includes(i),
          )
        : undefined;
    const round = playRound(
      state,
      { action, choice, bet: 10, demo: true, requestId: "simulation-only" },
      rng,
    );
    totalBet += round.cost;
    totalPaid += round.payout;
    totalLine += round.frames.reduce(
      (sum, frame) => sum + frame.wins.reduce((n, w) => n + w.amount, 0),
      0,
    );
    if (round.payout > 0) hits++;
    state = round.state;
    if (++guard > count * 200)
      throw Error("Feature sequence did not terminate");
  }
  console.log(
    JSON.stringify({
      variant,
      paidRounds: completed,
      actions: guard,
      stake: totalBet,
      paid: totalPaid,
      observedRtp: totalPaid / totalBet,
      lineRtp: totalLine / totalBet,
      otherRtp: (totalPaid - totalLine) / totalBet,
      hitPerAction: hits / guard,
      target: variant === "STANDARD" ? 0.965 : 0.97,
      status: "EXPLORATORY_NOT_APPROVED",
    }),
  );
}
