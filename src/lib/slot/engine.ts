// Server-authoritative engine. Imported by the server endpoint and tests only,
// never by the React components or the browser RNG client.
import { advanceBonus, createBonus, triggerBonuses } from "./bonus-system";
import { has, sanitizeConfig } from "./features";
import {
  choose,
  evaluate,
  generateGrid,
  MATH_MODEL,
  tumble,
} from "./math-model";
import { applyModifiers } from "./modifier-system";
import { capWin, multiplyWins } from "./multiplier-system";
import {
  money,
  type Config,
  type Event,
  type Frame,
  type GameState,
  type Random,
  type Request,
  type Round,
} from "./types";

export function playRound(
  previous: GameState,
  request: Request,
  rng: Random,
  options: { integerPoints?: boolean; tuning?: Config["tuning"] } = {},
): Round {
  const state = structuredClone(previous),
    events: Event[] = [],
    frames: Frame[] = [];
  let cost = 0,
    payout = 0,
    capped = false;
  const today = new Date().toISOString().slice(0, 10);
  if (state.day !== today) {
    state.day = today;
    state.mission = { spins: 0, wins: 0, bonus: 0, claimed: false };
    state.tournament = { points: 0, rounds: 0, best: 0 };
  }
  const award = (amount: number) => {
    const cap = capWin(
      options.integerPoints ? Math.floor(money(amount)) : amount,
      state.capStake,
      state.roundWin,
      state.config.tuning?.maxWin,
    );
    payout = money(payout + cap.amount);
    state.roundWin = money(state.roundWin + cap.amount);
    state.balance = money(state.balance + cap.amount);
    capped ||= cap.capped;
    return cap.amount;
  };
  const spend = (amount: number) => {
    if (options.integerPoints) amount = Math.ceil(money(amount));
    if (!Number.isFinite(amount) || amount < 0 || state.balance < amount)
      throw Error("Insufficient credits");
    cost = money(cost + amount);
    state.balance = money(state.balance - amount);
  };
  if (request.config) {
    if (state.bonus || state.freeSpins > 0 || state.respins > 0)
      throw Error("Finish the current feature before changing rules");
    state.config = sanitizeConfig(request.config);
  }
  if (options.tuning) state.config.tuning = structuredClone(options.tuning);
  const config: Config = state.config;
  if (request.action === "configure") {
    if (state.bonus || state.freeSpins || state.respins)
      throw Error("Finish the active feature first");
    events.push(
      {
        feature: 68,
        text: `${config.variant} target ${MATH_MODEL.targets[config.variant] * 100}% (unverified)`,
      },
      { feature: 67, text: `${config.volatility} reel strips selected` },
      {
        feature: 69,
        text: `Hit propensity ${config.hitFrequency}%: strip weights rebuilt`,
      },
    );
  } else if (request.action === "mission") {
    if (!has(config, 63) || state.mission.spins < 10 || state.mission.claimed)
      throw Error("Complete ten spins; claim once daily");
    state.mission.claimed = true;
    award(25);
    events.push({ feature: 63, text: "Daily mission claimed", amount: 25 });
  } else if (request.action === "gamble") {
    if (
      !has(config, 23) ||
      state.bonus ||
      state.freeSpins ||
      state.respins ||
      state.lastWin <= 0 ||
      state.gambleCount >= 3
    )
      throw Error("No eligible win to gamble (maximum three attempts)");
    if (request.choice !== 0 && request.choice !== 1)
      throw Error("Choose red or black");
    const risk = state.lastWin;
    spend(risk);
    const win = Math.floor(rng() * 2) === request.choice;
    const credited = win ? award(risk * 2) : 0;
    state.lastWin = credited;
    state.gambleCount++;
    events.push({
      feature: 23,
      text: win ? "Gamble won: doubled" : "Gamble lost",
      amount: credited,
    });
  } else if (state.bonus) {
    const amount = advanceBonus(
      state,
      request.action,
      request.choice,
      rng,
      events,
    );
    if (amount > 0) award(amount);
  } else if (request.action === "cashout") {
    if (!has(config, 55) || state.bank <= 0) throw Error("No unbanked bonus");
    award(state.bank);
    state.bank = 0;
    events.push({ feature: 55, text: "Bank collected" });
  } else if (
    request.action === "feature-buy" ||
    request.action === "bonus-buy"
  ) {
    if (state.freeSpins || state.respins)
      throw Error("Finish the current spins first");
    const superBuy = has(config, 58) && request.action === "feature-buy";
    const id = request.action === "bonus-buy" ? 2 : superBuy ? 58 : 1;
    if (!has(config, id))
      throw Error("Enable this feature in the demo laboratory");
    const bet = validBet(request.bet);
    state.capStake = bet;
    state.roundWin = 0;
    state.respinAwarded = 0;
    state.freeAwarded = 0;
    state.lastStake = bet;
    state.lastWin = 0;
    state.gambleCount = 0;
    spend(
      bet *
        (id === 2
          ? (config.tuning?.bonusBuy ?? 80)
          : superBuy
            ? (config.tuning?.superBuy ?? 150)
            : (config.tuning?.featureBuy ?? 100)),
    );
    if (id === 2) {
      const grid = generateGrid(config, rng);
      for (let x = 0; x < 5; x++) grid[x][0] = "Coin";
      grid[0][1] = "Coin";
      state.bonus = createBonus("hold", bet, grid, rng);
      frames.push({
        grid,
        wins: [],
        multiplier: 1,
        label: "Purchased Hold & Win",
      });
    } else {
      state.freeSpins = superBuy
        ? (config.tuning?.superSpins ?? 8)
        : (config.tuning?.freeSpins ?? 10);
      state.freeAwarded = state.freeSpins;
      state.freeStake = bet;
      state.freeWin = 0;
      state.superSpins = superBuy;
    }
    state.mission.bonus++;
    events.push({ feature: id, text: `Feature purchased for ${cost} credits` });
  } else if (request.action === "spin" || request.action === "respin") {
    if (request.action === "respin" && state.respins === 0)
      throw Error("No respins available");
    const free = state.freeSpins > 0,
      respin = !free && state.respins > 0;
    let bet = free
      ? state.freeStake
      : respin
        ? state.lastStake
        : validBet(request.bet);
    if (!free && !respin) {
      if (has(config, 35)) bet *= 2;
      state.capStake = bet;
      state.roundWin = 0;
      state.freeAwarded = 0;
      state.respinAwarded = 0;
      state.superSpins = false;
      let charge = bet;
      if (config.ante || has(config, 3)) {
        charge += bet * ((config.tuning?.antePercent ?? 25) / 100);
        events.push({
          feature: 3,
          text: `Ante: ${config.tuning?.antePercent ?? 25}% extra, double scatter weight`,
        });
      }
      if (has(config, 56)) {
        charge += bet * ((config.tuning?.doubleChancePercent ?? 50) / 100);
        events.push({
          feature: 56,
          text: `Double Chance: ${config.tuning?.doubleChancePercent ?? 50}% extra, enhanced scatter weight`,
        });
      }
      spend(money(charge));
      if (has(config, 35))
        events.push({ feature: 35, text: "xBet doubles cost and unit stake" });
    } else if (free) state.freeSpins--;
    else state.respins--;
    state.lastStake = bet;
    state.lastWin = 0;
    state.gambleCount = 0;
    state.mission.spins++;
    if (config.force === 50 && !free) {
      state.freeSpins = 1;
      state.freeStake = bet;
    }
    const working: Config = structuredClone(config);
    const forcedMode: Record<number, Config["mode"]> = {
      5: "cluster",
      6: "megaways",
      7: "anywhere",
      9: "multiway",
      39: "dual",
    };
    if (config.force && forcedMode[config.force])
      working.mode = forcedMode[config.force];
    if (has(config, 27)) {
      const extra = choose([14, 32, 34, 37, 43, 47], rng);
      working.enabled = [...working.enabled, extra];
      events.push({
        feature: 27,
        text: `Random trigger activated modifier ${extra}`,
      });
    }
    const boards = working.mode === "dual" ? 2 : 1;
    if (boards === 2)
      events.push({ feature: 39, text: "Two independent boards evaluated" });
    for (let board = 0; board < boards; board++) {
      let grid = applyModifiers(
        generateGrid(working, rng),
        state,
        working,
        rng,
        events,
      );
      if (state.superSpins) {
        grid[2][1] = "Mask";
        events.push({ feature: 58, text: "Super-spin guaranteed Mask" });
      }
      if (respin && has(config, 17) && state.lastGrid) {
        const counts = new Map<string, number>();
        state.lastGrid
          .flat()
          .forEach((v) => counts.set(v, (counts.get(v) ?? 0) + 1));
        const target = [...counts]
          .filter(([v]) => v !== "Sun" && v !== "Coin")
          .sort((a, b) => b[1] - a[1])[0]?.[0];
        grid = grid.map((c, x) =>
          c.map((v, y) =>
            state.lastGrid![x]?.[y] === target ||
            state.lastGrid![x]?.[y] === "Mask"
              ? state.lastGrid![x][y]
              : v,
          ),
        );
      }
      if (
        has(working, 46) &&
        state.sticky.length === 0 &&
        working.force === 46
      ) {
        grid[0][1] = "Mask";
        state.sticky = [[0, 1]];
      }
      for (
        let depth = 0;
        depth <
        (has(working, 4)
          ? (working.tuning?.cascadeDepth ?? MATH_MODEL.cascadeDepth)
          : 1);
        depth++
      ) {
        const evaluated = evaluate(grid, bet, working, has(working, 22));
        const paid = multiplyWins(
          evaluated,
          grid,
          state,
          working,
          rng,
          depth,
          free || config.force === 50,
          events,
        );
        let amount = paid.wins.reduce((sum, w) => sum + w.amount, 0);
        if (config.force === 70) amount = bet * 50000;
        const credited = award(amount);
        state.lastWin = money(state.lastWin + credited);
        if (free) state.freeWin = money(state.freeWin + credited);
        frames.push({
          grid: structuredClone(grid),
          wins: paid.wins,
          multiplier: paid.multiplier,
          label: `${boards > 1 ? `Board ${board + 1} · ` : ""}${depth === 0 ? "Reels settled" : `Tumble ${depth}`} · ${credited.toFixed(2)}`,
        });
        if (working.mode !== "lines" && working.mode !== "dual")
          events.push({
            feature: { cluster: 5, megaways: 6, anywhere: 7, multiway: 9 }[
              working.mode
            ],
            text: `${working.mode} evaluated`,
          });
        if (has(working, 22))
          events.push({
            feature: 22,
            text: "Both edges evaluated; duplicate cells deduplicated",
          });
        if (!evaluated.length || !has(working, 4) || capped) break;
        events.push({
          feature: 4,
          text: `Tumble ${depth + 1}: winning cells removed`,
        });
        grid = tumble(grid, evaluated, working, rng);
      }
      award(
        triggerBonuses(grid, state, working, rng, bet, events, {
          free,
          respin,
        }),
      );
      state.lastGrid = structuredClone(grid);
    }
    if (config.force === 55 && !state.bonus) {
      state.bonus = createBonus("ladder", bet, state.lastGrid!, rng);
      state.bonus.total = bet * 2;
      events.push({
        feature: 55,
        text: "Ladder bank ready: collect or risk another rung",
      });
    }
    state.ladder = payout > 0 ? Math.min(4, state.ladder + 1) : 0;
    if (has(config, 53)) {
      state.trail++;
      if (state.trail % 5 === 0 || config.force === 53) {
        award(bet * 5);
        events.push({ feature: 53, text: "Trail temple reached: 5× prize" });
      }
    }
    state.xp += Math.max(1, Math.floor(bet));
    if (config.force === 66) state.xp = Math.max(state.xp, state.level * 100);
    const nextLevel = 1 + Math.floor(state.xp / 100);
    if (has(config, 66) && nextLevel > state.level) {
      award((nextLevel - state.level) * 5);
      events.push({ feature: 66, text: `Level ${nextLevel}: reward credited` });
    }
    state.level = nextLevel;
    if (config.force === 62)
      state.xp = Math.max(state.xp, (state.vip + 1) * 500);
    const vip = Math.min(5, Math.floor(state.xp / 500));
    if (has(config, 62) && vip > state.vip) {
      award((vip - state.vip) * 10);
      events.push({ feature: 62, text: `VIP ${vip} unlocked` });
    }
    state.vip = vip;
    if (config.force === 63)
      state.mission.spins = Math.max(10, state.mission.spins);
    if (has(config, 63))
      events.push({
        feature: 63,
        text: `Daily mission ${Math.min(10, state.mission.spins)}/10`,
      });
    if (has(config, 60) || has(config, 61)) {
      const score = Math.floor((payout / bet) * 100);
      state.tournament.points += score;
      state.tournament.rounds++;
      state.tournament.best = Math.max(state.tournament.best, score);
      for (const id of [60, 61])
        if (has(config, id))
          events.push({ feature: id, text: `Tournament +${score} points` });
    }
    if (payout > 0) state.mission.wins++;
    for (const id of [67, 68, 69])
      if (has(config, id))
        events.push({
          feature: id,
          text:
            id === 67
              ? `${config.volatility} strips`
              : id === 68
                ? `${config.variant} target model`
                : `${config.hitFrequency}% hit propensity weights`,
        });
    if (has(config, 70) || capped)
      events.push({
        feature: 70,
        text: capped
          ? `${config.tuning?.maxWin ?? 25000}× cap reached`
          : `${config.tuning?.maxWin ?? 25000}× round and feature cap enforced`,
      });
  } else throw Error("Action not available in this phase");
  if (capped) {
    state.freeSpins = 0;
    state.respins = 0;
    state.bonus = null;
  }
  if (request.action === "spin" || request.action === "respin")
    state.lastWin = payout;
  if (state.freeSpins === 0 && state.respins === 0 && !state.bonus) {
    state.superSpins = false;
    if (!has(config, 45)) state.sticky = [];
  }
  state.seq++;
  if (!Number.isFinite(state.balance) || state.balance < 0)
    throw Error("Invalid wallet state");
  return {
    state,
    frames,
    events,
    cost,
    payout,
    capped,
    activeFeatures: [...new Set(events.map((e) => e.feature))],
  };
}
function validBet(bet: number): number {
  if (!Number.isInteger(bet) || bet < 1 || bet > 1000)
    throw Error("Stake must be an integer between 1 and 1,000");
  return bet;
}
