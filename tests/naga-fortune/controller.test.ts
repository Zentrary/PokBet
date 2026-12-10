import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameController, type ControllerHost } from "@/features/naga-fortune/lib/game-controller";
import { useFsm, useGame } from "@/features/naga-fortune/lib/fsm";
import type { Grid } from "@/features/naga-fortune/lib/engine";
import { FEATURE_BUY_COST_X, MAX_WIN_X, totalStake } from "@/features/naga-fortune/lib/math-model";

vi.mock("@/features/naga-fortune/lib/audio-manager", () => ({
  audio: {
    unlock: () => {},
    play: () => {},
    switchMusic: () => {},
    duck: () => {},
    setMuted: () => {},
    scheduleReelStop: () => {},
    suspend: () => {},
  },
}));

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fakeHost() {
  const log: string[] = [];
  const host: ControllerHost = {
    setBoard: (grid: Grid) => {
      log.push(`board:${grid.length}`);
    },
    spinReels: async (options) => {
      log.push("spin");
      options.onStop?.(4);
    },
    playWins: async () => {
      log.push("wins");
    },
    settle: () => log.push("settle"),
    showWin: async () => {
      log.push("showWin");
    },
    celebrate: () => log.push("celebrate"),
    showBlessing: () => log.push("blessing"),
    setMultiplier: () => {},
    setAnticipation: () => {},
    resetPresentation: () => {},
  };
  return { host, log };
}

describe("naga fortune · controller", () => {
  beforeEach(() => {
    useFsm.getState().reset();
    useGame.setState({
      balance: 10_000,
      bet: 10,
      ante: false,
      turbo: true,
      freeSpinsLeft: 0,
      freeSpinsTotal: 0,
      freeSpinsWin: 0,
      isFreeRun: false,
      ladder: 1,
      autoSpins: 0,
      stats: {
        spins: 0,
        wins: 0,
        tumbles: 0,
        freeRounds: 0,
        freeSpins: 0,
        bestX: 0,
        wagered: 0,
        returned: 0,
        jackpots: 0,
      },
      history: [],
      modal: null,
    });
    vi.spyOn(Math, "random").mockImplementation(seeded(20261210));
  });

  it("spins, settles and never changes the balance without an accounting entry", async () => {
    const { host, log } = fakeHost();
    const controller = new GameController({ host, instant: true });
    await controller.spin();

    const game = useGame.getState();
    const wins = game.history.reduce((sum, entry) => sum + entry.win, 0);
    expect(log).toContain("spin");
    expect(log.filter((entry) => entry === "board:5").length).toBeGreaterThan(0);
    expect(game.stats.spins).toBe(1);
    expect(game.history.length).toBeGreaterThan(0);
    expect(game.balance).toBe(Math.round(10_000 - totalStake(10, false) + wins));
    expect(useFsm.getState().phase).toBe("IDLE");
    for (const entry of game.history) {
      expect(entry.win / entry.bet).toBeLessThanOrEqual(MAX_WIN_X);
    }
  });

  it("refuses a spin that the balance cannot cover", async () => {
    useGame.setState({ balance: 3 });
    const { host } = fakeHost();
    const controller = new GameController({ host, instant: true });
    await controller.spin();
    expect(useGame.getState().stats.spins).toBe(0);
    expect(useGame.getState().balance).toBe(3);
    expect(useFsm.getState().phase).toBe("IDLE");
  });

  it("burns the buy price and returns the free-spin winnings", async () => {
    const { host, log } = fakeHost();
    const controller = new GameController({ host, instant: true });
    await controller.buyFreeSpins();

    const game = useGame.getState();
    const price = 10 * FEATURE_BUY_COST_X;
    const wins = game.history.reduce((sum, entry) => sum + entry.win, 0);
    expect(log).toContain("celebrate");
    expect(game.stats.freeRounds).toBe(1);
    expect(game.stats.freeSpins).toBeGreaterThanOrEqual(12);
    expect(game.isFreeRun).toBe(false);
    // Credits are rounded per payout while history keeps two decimals, so allow a point of slack.
    expect(Math.abs(game.balance - (10_000 - price + wins))).toBeLessThanOrEqual(2);
    expect(useFsm.getState().phase).toBe("IDLE");
  });

  it("blocks a second spin while a round is in flight", async () => {
    const { host } = fakeHost();
    const controller = new GameController({ host, instant: true });
    const first = controller.spin();
    const second = controller.spin();
    await Promise.all([first, second]);
    expect(useGame.getState().stats.spins).toBe(1);
  });

  it("passes the ante stake through and prices it at +25%", async () => {
    useGame.setState({ ante: true });
    const { host } = fakeHost();
    const controller = new GameController({ host, instant: true });
    await controller.spin();
    const game = useGame.getState();
    const wins = game.history.reduce((sum, entry) => sum + entry.win, 0);
    expect(Math.abs(game.balance - (10_000 - totalStake(10, true) + wins))).toBeLessThanOrEqual(2);
    expect(game.history[0]?.bet).toBe(totalStake(10, true));
  });
});
