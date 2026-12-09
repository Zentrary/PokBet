import { has } from "./features";
import { choose, MATH_MODEL } from "./math-model";
import {
  money,
  type Action,
  type Bonus,
  type Config,
  type Event,
  type GameState,
  type Grid,
  type Random,
} from "./types";
export function createBonus(
  type: Bonus["type"],
  stake: number,
  grid: Grid,
  rng: Random,
): Bonus {
  const held: Bonus["held"] = [];
  if (type === "hold")
    grid.forEach((c, reel) =>
      c.forEach((s, row) => {
        if (s === "Coin")
          held.push({
            reel,
            row,
            value: choose([1, 2, 5, 10, 25], rng) * stake,
          });
      }),
    );
  return {
    type,
    remaining: 3,
    level: 1,
    total: held.reduce((s, c) => s + c.value, 0),
    held,
    picked: [],
    prizes: [],
    stake,
  };
}
export function triggerBonuses(
  grid: Grid,
  state: GameState,
  config: Config,
  rng: Random,
  stake: number,
  events: Event[],
  context = { free: false, respin: false },
): number {
  const suns = grid.flat().filter((s) => s === "Sun").length,
    coins = grid.flat().filter((s) => s === "Coin").length;
  let award = 0;
  if (has(config, 8) && suns >= 3) {
    award +=
      stake * (config.tuning?.scatterPays ?? [2, 5, 20])[Math.min(5, suns) - 3];
    events.push({ feature: 8, text: `${suns} Sun Stones pay scatter prize` });
  }
  if (
    has(config, 16) &&
    suns >= 3 &&
    !context.free &&
    !context.respin &&
    state.freeSpins === 0
  ) {
    state.freeSpins = config.tuning?.freeSpins ?? 10;
    state.freeAwarded = state.freeSpins;
    state.freeStake = stake;
    state.freeWin = 0;
    state.mission.bonus++;
    events.push({ feature: 16, text: `${state.freeSpins} free spins awarded` });
  } else if (
    has(config, 57) &&
    suns >= 3 &&
    (state.freeSpins > 0 || config.force === 57)
  ) {
    const extra = Math.max(
      0,
      Math.min(
        5,
        (config.tuning?.maxFreeSpins ?? MATH_MODEL.maxFreeSpins) -
          state.freeAwarded,
      ),
    );
    state.freeSpins += extra;
    state.freeAwarded += extra;
    state.freeStake = stake;
    events.push({
      feature: 57,
      text: `${extra} free spins retriggered (${config.tuning?.maxFreeSpins ?? 50}-spin sequence limit)`,
    });
  }
  if (
    has(config, 17) &&
    suns === 2 &&
    !context.respin &&
    state.respinAwarded < 3
  ) {
    state.respins = Math.min(3, state.respins + 1);
    state.respinAwarded++;
    events.push({ feature: 17, text: "One free respin awarded" });
  }
  if (
    has(config, 46) &&
    (grid.flat().includes("Mask") || config.force === 46) &&
    !context.respin &&
    !context.free &&
    state.respinAwarded === 0
  ) {
    state.respins = 2;
    state.respinAwarded = 2;
    events.push({ feature: 46, text: "Two sticky respins awarded" });
  }
  if (has(config, 19) && coins > 0 && grid.flat().includes("Mask")) {
    award += coins * stake * 2;
    events.push({ feature: 19, text: `Mask collects ${coins} Coins` });
  }
  if (has(config, 24)) {
    state.jackpot = money(state.jackpot + stake * 0.01);
    if (coins >= 5) {
      award += state.jackpot;
      events.push({
        feature: 24,
        text: "Progressive temple jackpot collected",
        amount: state.jackpot,
      });
      state.jackpot = 1000;
    }
  }
  if (has(config, 64)) {
    state.network = money(state.network + stake * 0.005);
    if (coins >= 6) {
      award += state.network;
      events.push({
        feature: 64,
        text: "Network jackpot collected",
        amount: state.network,
      });
      state.network = 5000;
    }
  }
  if (
    has(config, 25) &&
    grid.every((c) => c[Math.min(1, c.length - 1)] === "Eagle")
  ) {
    award += stake * 500;
    events.push({ feature: 25, text: "Fixed Eagle jackpot: 500×" });
  }
  const wantsHold = [18, 28, 29].some((id) => has(config, id)) && coins >= 6;
  if (!state.bonus && wantsHold) {
    state.bonus = createBonus("hold", stake, grid, rng);
    state.mission.bonus++;
    for (const id of [18, 28, 29])
      if (has(config, id))
        events.push({ feature: id, text: "Hold & Win opened" });
  }
  if (!state.bonus) {
    for (const [id, type] of [
      [26, "wheel"],
      [52, "pick"],
      [54, "ladder"],
    ] as const) {
      if (has(config, id) && (config.force === id || rng() < 0.025)) {
        state.bonus = createBonus(type, stake, grid, rng);
        state.mission.bonus++;
        events.push({ feature: id, text: `${type} bonus opened` });
        break;
      }
    }
  }
  return money(award);
}
export function advanceBonus(
  state: GameState,
  action: Action,
  choice: number | undefined,
  rng: Random,
  events: Event[],
): number {
  const b = state.bonus;
  if (!b) throw Error("No active bonus");
  const complete = () => {
    const total = b.total;
    state.bonus = null;
    return money(total);
  };
  if (action === "cashout") {
    if (!has(state.config, 55))
      throw Error("Enable Cashout Feature to bank early");
    if (b.type !== "ladder" && b.type !== "hold")
      throw Error("Complete the picks or wheel first");
    events.push({ feature: 55, text: "Bonus banked without further risk" });
    return complete();
  }
  if (b.type === "pick") {
    if (
      action !== "pick" ||
      !Number.isInteger(choice) ||
      (choice ?? -1) < 0 ||
      (choice ?? 9) > 8 ||
      b.picked.includes(choice!)
    )
      throw Error("Choose an unopened tablet");
    const award = choose([1, 2, 3, 5, 10, 20], rng) * b.stake;
    b.picked.push(choice!);
    b.prizes.push(award);
    b.total += award;
    b.remaining--;
    events.push({
      feature: 52,
      text: `Tablet ${choice! + 1} revealed`,
      amount: award,
    });
    return b.remaining === 0 ? complete() : 0;
  }
  if (b.type === "wheel") {
    if (action !== "wheel") throw Error("Spin the bonus wheel");
    const multiplier = choose([1, 2, 3, 5, 8, 10, 25, 100], rng);
    b.total = multiplier * b.stake;
    events.push({
      feature: 26,
      text: `Wheel stops at ${multiplier}×`,
      amount: b.total,
    });
    return complete();
  }
  if (b.type === "ladder") {
    if (action !== "climb") throw Error("Choose climb or bank");
    if (rng() < 0.28) {
      b.total = 0;
      events.push({ feature: 54, text: "Ladder trap: unbanked bonus lost" });
      return complete();
    }
    b.total = money(b.stake * 2 ** b.level);
    b.level++;
    events.push({
      feature: 54,
      text: `Climbed to rung ${b.level - 1}`,
      amount: b.total,
    });
    return b.level > 5 ? complete() : 0;
  }
  if (action !== "respin") throw Error("Respin the locked Coins");
  let added = 0;
  for (let x = 0; x < 5; x++)
    for (let y = 0; y < 3; y++)
      if (!b.held.some((c) => c.reel === x && c.row === y) && rng() < 0.12) {
        const value = choose([1, 2, 5, 10, 25], rng) * b.stake * b.level;
        b.held.push({ reel: x, row: y, value });
        b.total += value;
        added++;
      }
  b.remaining = added > 0 ? 3 : b.remaining - 1;
  if (has(state.config, 28)) {
    const links = b.held.filter((c) =>
      b.held.some(
        (d) => Math.abs(c.reel - d.reel) + Math.abs(c.row - d.row) === 1,
      ),
    ).length;
    if (added > 0 && links > 0) {
      const add = money(links * b.stake * 0.5);
      b.total += add;
      events.push({
        feature: 28,
        text: `${links} linked Coins collect an extra prize`,
        amount: add,
      });
    }
  }
  if (has(state.config, 29) && b.held.length >= 6 && b.level < 3) {
    b.level++;
    b.remaining = 3;
    events.push({
      feature: 29,
      text: `Hold bonus advanced to level ${b.level}`,
    });
  }
  events.push({
    feature: 18,
    text: `${added} new Coins · ${b.remaining} respins remain`,
  });
  return b.remaining === 0 || b.held.length === 15 ? complete() : 0;
}
