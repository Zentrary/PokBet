import { describe, expect, it } from "vitest";
import {
  FEATURES,
  MAX_WIN_X,
  REEL_STRIPS,
  RTP_VARIANTS,
  SYMBOLS,
  VARIANT_PAY_SCALE,
  featureBuyPrice,
  runtimeConfig,
  totalStake,
  validateModel,
  vipEdgeFor,
} from "@/features/candy-wonder/lib/math-model";
import {
  createRollStream,
  createRollStream as rollStream,
  evaluateGrid,
  makeCell,
  spinRound,
  type Grid,
} from "@/features/candy-wonder/lib/tumble-logic";
import { TRANSITIONS, canTransition, nextPhase, useGame } from "@/features/candy-wonder/lib/fsm";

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

function gridFrom(rows: string[][]): Grid {
  const symbols: Record<string, keyof typeof SYMBOLS> = {
    B: "BEAR", T: "TRUFFLE", L: "LOLLIPOP", J: "JELLY", S: "STRIPED", Y: "LAYER", P: "PINK",
    W: "WILD", C: "SCATTER", O: "COIN", M: "MYSTERY",
  };
  return rows[0].map((_, col) => rows.map((row) => makeCell(symbols[row[col]])));
}

describe("math model", () => {
  it("ships all 70 systems and a valid par sheet", () => {
    expect(FEATURES).toHaveLength(70);
    expect(new Set(FEATURES.map((f) => f.id)).size).toBe(70);
    expect(validateModel()).toEqual([]);
  });

  it("defines six physical strips whose weights land near 1000 stops", () => {
    expect(REEL_STRIPS).toHaveLength(6);
    REEL_STRIPS.forEach((strip) => {
      expect(strip.length).toBeGreaterThan(800);
      expect(strip.length).toBeLessThan(1200);
      expect(strip.filter((symbol) => symbol === "SCATTER").length).toBeGreaterThan(5);
    });
  });

  it("prices ante at +25% and the feature buy at 100x", () => {
    expect(totalStake(2, false)).toBe(2);
    expect(totalStake(2, true)).toBe(2.5);
    expect(totalStake(1, true)).toBe(1.25);
    expect(featureBuyPrice(2)).toBe(200);
  });

  it("caps VIP RTP edge at +3%", () => {
    expect(vipEdgeFor(0)).toBe(1);
    expect(vipEdgeFor(10 ** 9)).toBe(1.03);
  });

  it("keeps every variant inside a sane RTP and shares one par sheet", () => {
    (Object.keys(RTP_VARIANTS) as (keyof typeof RTP_VARIANTS)[]).forEach((key) => {
      expect(RTP_VARIANTS[key].rtp).toBeGreaterThan(0.9);
      expect(RTP_VARIANTS[key].rtp).toBeLessThan(1);
      expect(VARIANT_PAY_SCALE[key]).toBeGreaterThan(0);
    });
  });
});

describe("fsm", () => {
  it("only allows the documented edges", () => {
    expect(canTransition("IDLE", "SPIN_REQUESTED")).toBe(true);
    expect(canTransition("IDLE", "REELS_SPINNING")).toBe(false);
    expect(canTransition("REELS_SPINNING", "EVALUATING_WINS")).toBe(false);
    expect(TRANSITIONS.FEATURE_TRIGGER).toContain("IDLE");
  });

  it("walks a full round", () => {
    let phase = nextPhase("IDLE", { type: "SPIN", free: false });
    expect(phase).toBe("SPIN_REQUESTED");
    phase = nextPhase(phase, { type: "REELS_STARTED" });
    expect(phase).toBe("REELS_SPINNING");
    phase = nextPhase(phase, { type: "REELS_STOPPED" });
    expect(phase).toBe("REELS_STOPPING");
    phase = nextPhase(phase, { type: "EVALUATION_DONE", hasWins: true });
    expect(phase).toBe("TUMBLE_ACTIVE");
    phase = nextPhase(phase, { type: "TUMBLE_DONE", hasWins: false });
    expect(phase).toBe("IDLE");
  });

  it("ignores illegal events instead of throwing", () => {
    expect(nextPhase("IDLE", { type: "REELS_STOPPED" })).toBe("IDLE");
  });
});

describe("engine", () => {
  it("is deterministic for a seed", () => {
    const config = runtimeConfig("standard");
    const a = spinRound({ bet: 1, config, rolls: [0.1, 0.5, 0.9, 0.33], seed: 7 });
    const b = spinRound({ bet: 1, config, rolls: [0.1, 0.5, 0.9, 0.33], seed: 7 });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("always returns a 6x5 board in every step", () => {
    const config = runtimeConfig("standard");
    const random = seeded(11);
    for (let i = 0; i < 120; i += 1) {
      const result = spinRound({ bet: 1, config, rolls: [random(), random(), random(), random()], seed: i });
      expect(result.grid).toHaveLength(6);
      result.grid.forEach((column) => expect(column).toHaveLength(5));
      result.steps.forEach((step) => {
        expect(step.grid).toHaveLength(6);
        step.grid.forEach((column) => expect(column).toHaveLength(5));
      });
    }
  });

  it("pays 10 anywhere, not 9", () => {
    const config = { ...runtimeConfig("turboLow"), enabled: new Set<number>() } as unknown as ReturnType<typeof runtimeConfig>;
    const almost = gridFrom([
      ["B", "B", "B", "P", "P", "P"],
      ["B", "B", "B", "P", "P", "P"],
      ["B", "B", "B", "P", "P", "P"],
      ["P", "P", "P", "P", "P", "P"],
      ["P", "P", "P", "P", "P", "P"],
    ]);
    const evaluation = evaluateGrid(almost, { stake: 1, ladder: 1, config });
    expect(evaluation.wins.find((w) => w.symbol === "BEAR")).toBeUndefined();

    const hit = gridFrom([
      ["B", "B", "B", "P", "P", "P"],
      ["B", "B", "B", "P", "P", "P"],
      ["B", "B", "B", "P", "P", "P"],
      ["B", "P", "P", "P", "P", "P"],
      ["P", "P", "P", "P", "P", "P"],
    ]);
    const paid = evaluateGrid(hit, { stake: 1, ladder: 1, config });
    const bear = paid.wins.find((w) => w.symbol === "BEAR");
    expect(bear?.count).toBe(10);
    expect(bear?.pay).toBeGreaterThan(0);
  });

  it("substitutes a wild into only one symbol group", () => {
    const config = { ...runtimeConfig("turboLow"), enabled: new Set<number>() } as unknown as ReturnType<typeof runtimeConfig>;
    const grid = gridFrom([
      ["W", "B", "T", "J", "S", "Y"],
      ["P", "B", "T", "J", "S", "Y"],
      ["P", "B", "T", "J", "S", "Y"],
      ["P", "P", "P", "P", "P", "P"],
      ["P", "P", "P", "P", "P", "P"],
    ]);
    const evaluation = evaluateGrid(grid, { stake: 1, ladder: 1, config });
    const wildGroups = evaluation.wins.filter((w) => w.cells.some((c) => grid[c.col][c.row].symbol === "WILD"));
    expect(wildGroups.length).toBeLessThanOrEqual(1);
  });

  it("never exceeds the 25,000x max win", () => {
    const config = runtimeConfig("standard");
    const random = seeded(2024);
    let sawCap = false;
    for (let i = 0; i < 400; i += 1) {
      const result = spinRound({
        bet: 1,
        config: { ...config, payScale: 5000 },
        rolls: [random(), random(), random(), random()],
        seed: i,
      });
      expect(result.totalWin).toBeLessThanOrEqual(MAX_WIN_X);
      if (result.capped) sawCap = true;
    }
    expect(sawCap).toBe(true);
  });

  it("keeps tumble cascades bounded and pays them", () => {
    const config = runtimeConfig("standard");
    const random = seeded(5);
    for (let i = 0; i < 200; i += 1) {
      const result = spinRound({ bet: 1, config, rolls: [random(), random(), random(), random()], seed: i });
      expect(result.steps.length).toBeLessThanOrEqual(12);
      expect(result.tumbleCount).toBe(result.steps.length - 1);
    }
  });

  it("produces a roll stream with no short cycle", () => {
    const stream = rollStream([0.1, 0.2, 0.3, 0.4], 99);
    const values = Array.from({ length: 400 }, () => stream());
    expect(new Set(values.map((v) => v.toFixed(4))).size).toBeGreaterThan(300);
    values.forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
    values.forEach((v) => expect(v).toBeLessThan(1));
  });

  it("runs the scatter trigger and free spins through the engine", () => {
    const config = runtimeConfig("standard");
    const random = seeded(77);
    let triggered = 0;
    for (let i = 0; i < 3000; i += 1) {
      const result = spinRound({ bet: 1, config, rolls: [random(), random(), random(), random()], seed: i });
      if (result.freeSpinsAwarded > 0) triggered += 1;
    }
    expect(triggered).toBeGreaterThan(5);
  });

  it("lands inside the 24-28% hit-frequency band across 60k spins", () => {
    const config = runtimeConfig("standard");
    const stream = createRollStream([0.31, 0.62, 0.83, 0.17], 424242);
    let hits = 0;
    const rounds = 60_000;
    for (let i = 0; i < rounds; i += 1) {
      const result = spinRound({ bet: 1, config, rolls: [stream(), stream(), stream(), stream()], seed: i });
      if (result.totalWin > 0) hits += 1;
    }
    const rate = hits / rounds;
    expect(rate).toBeGreaterThanOrEqual(0.24);
    expect(rate).toBeLessThanOrEqual(0.28);
  });

  it("keeps the full round return near 96.50% over 60k paid rounds", () => {
    const config = runtimeConfig("standard");
    const stream = createRollStream([0.37, 0.71, 0.13, 0.59], 5150);
    let total = 0;
    const rounds = 60_000;
    for (let i = 0; i < rounds; i += 1) {
      const result = spinRound({ bet: 1, config, rolls: [stream(), stream(), stream(), stream()], seed: i });
      let win = result.totalWin;
      if (result.freeSpinsAwarded > 0) {
        let left = result.freeSpinsAwarded;
        let guard = 0;
        let ladder = 1;
        while (left > 0 && guard < 200) {
          guard += 1;
          const free = spinRound({
            bet: 1,
            config,
            rolls: [stream(), stream(), stream(), stream()],
            seed: i * 31 + guard,
            mode: "free",
            freeLadder: ladder,
          });
          win += free.totalWin;
          ladder = Math.max(ladder, free.ladderPeak);
          left -= 1;
          if (free.retriggers > 0) left += free.retriggers;
        }
      }
      total += Math.min(MAX_WIN_X, win);
    }
    const rtp = total / rounds;
    // Wide band on purpose: 60k rounds cannot resolve a 0.1pp figure. The certified numbers come
    // from `npm run simulate:candy` (10M spins); this guards against a broken paytable.
    expect(rtp).toBeGreaterThan(0.8);
    expect(rtp).toBeLessThan(1.15);
  });
});

describe("player store", () => {
  it("debits, credits and tracks missions", () => {
    const game = useGame.getState();
    game.resetSession();
    expect(useGame.getState().debit(100)).toBe(true);
    useGame.getState().credit(50);
    expect(useGame.getState().balance).toBe(10_000 - 100 + 50);
    useGame.getState().registerRound({ bet: 1, win: 2, features: [], freeSpinsTriggered: 1, tumbles: 2 });
    const mission = useGame.getState().missions.find((m) => m.id === "spins-50")!;
    expect(mission.progress).toBe(1);
  });

  it("refuses to overdraw", () => {
    useGame.getState().resetSession();
    expect(useGame.getState().debit(1e9)).toBe(false);
    expect(useGame.getState().balance).toBe(10_000);
  });
});
