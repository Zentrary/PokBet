import { has } from "./features";
import { choose, MATH_MODEL } from "./math-model";
import {
  money,
  type Config,
  type Event,
  type GameState,
  type Grid,
  type Random,
  type Win,
} from "./types";
export function multiplyWins(
  wins: Win[],
  grid: Grid,
  state: GameState,
  config: Config,
  rng: Random,
  cascade: number,
  free: boolean,
  events: Event[],
): { wins: Win[]; multiplier: number } {
  let common = 1;
  const apply = (id: number, factor: number) => {
    if (has(config, id)) {
      common *= factor;
      events.push({ feature: id, text: `${factor}× applied`, amount: factor });
    }
  };
  apply(30, Math.min(10, 1 + cascade));
  apply(48, choose([2, 3, 5, 10], rng));
  apply(49, 2);
  if (free) apply(50, state.superSpins ? 5 : 3);
  apply(51, [1, 2, 3, 5, 10][Math.min(4, state.ladder)]);
  apply(36, 2);
  const spotlight = Math.floor(rng() * 5);
  return {
    multiplier: common,
    wins: wins.map((w) => {
      let local = 1;
      if (has(config, 13) && w.cells.some(([x, y]) => grid[x][y] === "Mask")) {
        local *= 2;
        events.push({ feature: 13, text: "Winning Mask doubles the line" });
      }
      if (has(config, 41) && w.cells.some(([x]) => x === spotlight)) {
        local *= 3;
        events.push({
          feature: 41,
          text: `Spotlight reel ${spotlight + 1}: 3×`,
        });
      }
      return { ...w, amount: money(w.amount * local * common) };
    }),
  };
}
export function capWin(
  amount: number,
  stake: number,
  already = 0,
  maxWin: number = MATH_MODEL.maxWin,
): { amount: number; capped: boolean } {
  const ceiling = Math.max(0, money(stake * maxWin - already));
  return {
    amount: money(Math.max(0, Math.min(amount, ceiling))),
    capped: amount > ceiling,
  };
}
