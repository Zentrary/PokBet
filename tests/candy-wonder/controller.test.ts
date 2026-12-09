import { beforeEach, describe, expect, it, vi } from "vitest";
import { GameController, type ControllerHost } from "@/features/candy-wonder/lib/game-controller";
import { useFsm, useGame } from "@/features/candy-wonder/lib/fsm";
import type { Cell } from "@/features/candy-wonder/lib/tumble-logic";

vi.mock("@/features/candy-wonder/lib/audio-manager", () => ({
  audio: {
    unlock: () => {},
    play: () => {},
    scheduleReelStop: () => {},
    scheduleRiser: () => {},
    duck: () => {},
    switchMusic: () => {},
    setMuted: () => {},
    suspend: () => {},
  },
}));

function fakeHost(log: string[]): ControllerHost {
  const columns = (cells: Cell[][]) => cells;
  return {
    setReelWindow: (cells) => void columns(cells),
    spinReels: async () => {
      log.push("spin");
    },
    playWins: async () => {
      log.push("wins");
    },
    playTumble: async () => {
      log.push("tumble");
    },
    showWin: async () => {
      log.push("showWin");
    },
    celebrate: () => log.push("celebrate"),
    setAnticipation: () => {},
  };
}

describe("controller", () => {
  beforeEach(() => {
    useFsm.getState().reset();
    useGame.getState().resetSession();
    useGame.getState().setToast(null);
  });

  it("returns to IDLE after a paid round and debits the stake", async () => {
    const log: string[] = [];
    useGame.setState({ bet: 1, ante: false });
    const controller = new GameController({ host: fakeHost(log) });
    const before = useGame.getState().balance;
    const result = await controller.spin();
    expect(result).not.toBeNull();
    expect(useFsm.getState().phase).toBe("IDLE");
    // Balance = stake debited, win credited back. Assert the ledger identity, not the sign of a
    // single random round.
    expect(useGame.getState().balance).toBeCloseTo(before - 1 + (result?.totalWin ?? 0), 2);
    expect(result?.bet).toBe(1);
    expect(log).toContain("spin");
  });

  it("refuses to spin without funds and stays IDLE", async () => {
    useGame.setState({ balance: 0 });
    const controller = new GameController({ host: fakeHost([]) });
    const result = await controller.spin();
    expect(result).toBeNull();
    expect(useFsm.getState().phase).toBe("IDLE");
    expect(useGame.getState().balance).toBe(0);
  });

  it("does not allow a second spin while one is running", async () => {
    const controller = new GameController({ host: fakeHost([]) });
    const first = controller.spin();
    const second = await controller.spin();
    expect(second).toBeNull();
    await first;
  });

  it("runs the whole free-spin chain from a bought round and leaves the FSM idle", async () => {
    const log: string[] = [];
    useGame.setState({ balance: 100_000, bet: 1 });
    const controller = new GameController({ host: fakeHost(log) });
    const result = await controller.buyFreeSpins();
    expect(result).not.toBeNull();
    expect(useFsm.getState().phase).toBe("IDLE");
    expect(useGame.getState().isFreeRun).toBe(false);
    expect(useGame.getState().freeSpinsTotalWin).toBeGreaterThanOrEqual(0);
    // 100x stake debited, free-spin total credited back.
    expect(useGame.getState().balance).toBeCloseTo(100_000 - 100 + useGame.getState().freeSpinsTotalWin, 1);
    expect(controller.isRunning).toBe(false);
  });

  it("keeps the free-spin ladder across the chain", async () => {
    const controller = new GameController({ host: fakeHost([]) });
    useGame.setState({ balance: 100_000 });
    const config = { ...(await import("@/features/candy-wonder/lib/math-model")).runtimeConfig("bonusBuy") };
    useGame.getState().startFreeRun(3);
    for (let i = 0; i < 3; i += 1) {
      await (controller as unknown as { runRound: (input: unknown) => Promise<unknown> }).runRound({
        stake: 1,
        mode: "free",
        config,
        freeSpinIndex: i,
        freeTotal: 3,
      });
    }
    expect(useGame.getState().freeLadder).toBeGreaterThanOrEqual(1);
    useGame.getState().endFreeRun();
  });

  it("charges the ante price and the feature buy price correctly", async () => {
    const controller = new GameController({ host: fakeHost([]) });
    useGame.setState({ balance: 100_000, bet: 2, ante: true });
    const before = useGame.getState().balance;
    const result = await controller.spin();
    expect(result?.stake).toBeCloseTo(2.5, 2);
    expect(before - useGame.getState().balance).toBeCloseTo(2.5 - (result?.totalWin ?? 0), 2);
    expect(controller.price()).toBe(200);
    expect(controller.canAct()).toBe(true);
  });
});
