/**
 * Naga Fortune — round orchestrator.
 *
 * The controller is the only place that talks to both the engine and the store. It owns the
 * timeline of a round (spin → land → win → tumble → feature) and hands every visual instruction to
 * a `ControllerHost`. The Pixi stage, and the headless fallback used when a device cannot create a
 * GPU context, both implement that interface, so the arithmetic never depends on the renderer.
 */

import { useFsm, useGame, type GameStore } from "./fsm";
import { resolveSpin, retriggerAward, type Frame, type Grid, type WayWin } from "./engine";
import { audio } from "./audio-manager";
import {
  FREE_LADDER_CAP,
  SCATTER_TRIGGER,
  buyPrice,
  multiplierLabel,
  totalStake,
  winTierFor,
  type JackpotKey,
} from "./math-model";

export interface ControllerHost {
  /** Snaps an authoritative board into the reels (no animation). */
  setBoard: (grid: Grid, options?: { instant?: boolean }) => void;
  /** Spins, then lands on whatever board is currently set. */
  spinReels: (options: {
    duration: number;
    anticipation: boolean;
    /** Called with the reel index as each reel lands. */
    onStop?: (reel: number) => void;
  }) => Promise<void>;
  /** Highlights the winning cells, pops them, and drops the refilled board in. */
  playWins: (wins: WayWin[], removed: [number, number][], next: Grid) => Promise<void>;
  /** Keeps the landed board, used after the final frame. */
  settle: (grid: Grid) => void;
  /** Counts the round win up in the middle of the cabinet. */
  showWin: (amount: number, x: number) => Promise<void>;
  celebrate: (
    kind: "free" | "big" | "mega" | "epic" | "max" | "jackpot",
    payload?: { jackpot?: JackpotKey; value?: number },
  ) => void;
  showBlessing: (cells: [number, number][]) => void;
  setMultiplier: (value: number) => void;
  setAnticipation: (active: boolean) => void;
  /** Clears win highlights, multipliers and banners. */
  resetPresentation: () => void;
}

export interface GameControllerOptions {
  host: ControllerHost;
  onBoard?: (grid: Grid) => void;
  onRound?: (summary: { win: number; mode: GameStore["mode"]; jackpot: JackpotKey | null }) => void;
  /** Test hook: skip every dramatic pause (the maths and the store are unaffected). */
  instant?: boolean;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class GameController {
  private host: ControllerHost;
  private onBoard?: GameControllerOptions["onBoard"];
  private onRound?: GameControllerOptions["onRound"];
  private cancelled = false;
  private running = false;
  private instant: boolean;

  constructor(options: GameControllerOptions) {
    this.host = options.host;
    this.onBoard = options.onBoard;
    this.onRound = options.onRound;
    this.instant = options.instant ?? false;
  }

  private wait(ms: number): Promise<void> {
    return this.instant ? Promise.resolve() : sleep(this.t(ms));
  }

  get busy(): boolean {
    return this.running;
  }

  private get game(): GameStore {
    return useGame.getState();
  }

  private get turbo(): boolean {
    return this.game.turbo;
  }

  /** Scales a base duration by turbo mode. */
  private t(ms: number): number {
    return this.turbo ? Math.max(40, ms * 0.45) : ms;
  }

  cancel(): void {
    this.cancelled = true;
  }

  private guardAffordable(cost: number): boolean {
    const game = this.game;
    if (game.balance < cost) {
      game.setToast({
        text: "พอยต์ไม่พอสำหรับเดิมพันนี้",
        detail: "Not enough points for this stake",
        tone: "error",
      });
      audio.play("error");
      return false;
    }
    return true;
  }

  /**
   * One paid spin (or one free spin when a free-spin session is running).
   * Returns when the whole round — including every tumble and the free-spin session — is done.
   */
  async spin(): Promise<void> {
    if (this.running || useFsm.getState().phase !== "IDLE") return;
    const game = this.game;
    if (game.isFreeRun) return this.freeSpin();
    if (!this.guardAffordable(totalStake(game.bet, game.ante))) return;

    this.running = true;
    this.cancelled = false;
    try {
      await this.paidSpin();
    } finally {
      this.running = false;
    }
  }

  /** Buys the free-spin feature for `FEATURE_BUY_COST_X × bet`. */
  async buyFreeSpins(): Promise<void> {
    if (this.running || useFsm.getState().phase !== "IDLE") return;
    const game = this.game;
    if (game.isFreeRun) return;
    const price = buyPrice(game.bet);
    if (!this.guardAffordable(price)) return;

    this.running = true;
    this.cancelled = false;
    try {
      game.debit(price);
      game.growJackpots(price);
      game.setScatters(SCATTER_TRIGGER);
      game.beginFreeRun(SCATTER_TRIGGER);
      game.openModal(null);
      audio.unlock();
      audio.switchMusic("free");
      audio.play("feature");
      useFsm.getState().send({ type: "FEATURE_START" });
      this.host.setAnticipation(false);
      this.host.celebrate("free");
      await this.wait(1500);
      await this.runFreeSession();
    } finally {
      this.running = false;
    }
  }

  private async paidSpin(): Promise<void> {
    const game = this.game;
    const fsm = useFsm.getState();
    const stake = totalStake(game.bet, game.ante);

    fsm.send({ type: "SPIN" });
    game.debit(stake);
    game.growJackpots(stake);
    game.setScatters(0);
    game.setToast(null);
    this.host.resetPresentation();
    audio.unlock();
    audio.play("spin");
    if (!this.turbo) audio.switchMusic("base");

    const { outcome } = resolveSpin({ bet: stake, ante: game.ante, rng: Math.random });
    this.host.setBoard(outcome.frames[0].grid);
    this.onBoard?.(outcome.frames[0].grid);

    // Anticipation is honest: the scatter count is already known, it is only the tease that plays.
    const anticipation = outcome.scatterCount >= 2 && !outcome.freeSpinsAwarded;
    this.host.setAnticipation(anticipation);

    fsm.send({ type: "REELS_STARTED" });
    await this.host.spinReels({
      duration: this.t(1500),
      anticipation: anticipation && outcome.scatterCount >= 2,
      onStop: () => audio.play("stop"),
    });
    fsm.send({ type: "REELS_STOPPED" });

    if (outcome.blessing) {
      this.host.showBlessing(outcome.blessing.cells);
      audio.play("blessing");
      game.setToast({
        text: "พญานาคประทานพร!",
        detail: "Naga's Blessing — extra wilds",
        tone: "feature",
      });
      await this.wait(900);
    }

    game.setScatters(outcome.scatterCount);
    await this.playFrames(outcome.frames, stake, "base", 0);

    // The engine's jackpot figure is only a tier estimate; the exact amount comes from the
    // progressive pool the player can actually see, so it is credited by `awardJackpot` alone.
    const jackpotPaid = outcome.jackpot ? await this.awardJackpot(outcome.jackpot, stake) : 0;
    const cashWin = Math.max(0, outcome.totalWin - outcome.jackpotWin);
    if (cashWin > 0) game.credit(cashWin);

    game.registerRound({
      bet: stake,
      win: cashWin + jackpotPaid,
      mode: "base",
      tumbles: Math.max(0, outcome.frames.length - 1),
      freeSpins: outcome.freeSpinsAwarded,
      topMultiplier: outcome.topMultiplier,
      jackpot: outcome.jackpot,
    });

    if (outcome.scatterCount >= SCATTER_TRIGGER) {
      game.beginFreeRun(outcome.scatterCount);
      game.openModal("freeSpins");
      audio.switchMusic("free");
      audio.play("feature");
      useFsm.getState().send({ type: "FEATURE_START" });
      this.host.celebrate("free");
      await this.wait(2200);
      game.openModal(null);
      await this.runFreeSession();
    }

    this.finishRound();
  }

  /**
   * Plays every frame of a resolved round: highlight → pop → drop, then the win counter.
   * Frame 0 has already been landed by `spinReels`, so its wins are shown before the first drop.
   */
  private async playFrames(
    frames: Frame[],
    stake: number,
    mode: GameStore["mode"],
    priorWin: number,
  ): Promise<{ win: number; tumbles: number }> {
    const fsm = useFsm.getState();
    void priorWin;
    let tumbles = 0;

    for (let index = 0; index < frames.length; index += 1) {
      if (this.cancelled) break;
      const frame = frames[index];
      const next = frames[index + 1]?.grid ?? frame.grid;

      if (frame.wins.length > 0) {
        this.host.setMultiplier(frame.multiplier);
        audio.play("win");
        fsm.send({ type: "EVALUATION_DONE", hasWins: true });
        await this.host.playWins(frame.wins, frame.removed, next);
        if (index < frames.length - 1) {
          tumbles += 1;
          audio.play("tumble");
          fsm.send({ type: "TUMBLE_START" });
          await this.wait(180);
          fsm.send({ type: "TUMBLE_DONE", hasWins: frames[index + 1].wins.length > 0 });
        }
      } else {
        this.host.settle(frame.grid);
        fsm.send({ type: "EVALUATION_DONE", hasWins: false });
      }
    }

    const roundWin = frames.reduce((sum, frame) => sum + frame.win, 0);
    if (roundWin > 0) {
      const x = stake > 0 ? roundWin / stake : 0;
      await this.host.showWin(roundWin, x);
      const tier = winTierFor(x);
      if (tier) {
        audio.play(tier === "nice" ? "win" : tier === "max" ? "jackpot" : "bigWin");
        if (tier !== "nice") this.host.celebrate(tier);
      }
    }
    if (mode === "free") {
      this.host.setMultiplier(useGame.getState().ladder);
    }
    return { win: roundWin, tumbles };
  }

  private async freeSpin(): Promise<void> {
    if (this.game.freeSpinsLeft <= 0) {
      this.finishRound();
      return;
    }
    this.running = true;
    this.cancelled = false;
    try {
      await this.runFreeSession();
    } finally {
      this.running = false;
    }
  }

  /** Runs the whole free-spin session, including retriggers, back to back. */
  private async runFreeSession(): Promise<void> {
    const game = this.game;
    const stake = game.bet;
    game.setScatters(0);
    this.host.resetPresentation();

    let guard = 0;
    let sessionWin = 0;

    while (useGame.getState().freeSpinsLeft > 0 && guard < 200 && !this.cancelled) {
      guard += 1;
      const ladder = Math.min(FREE_LADDER_CAP, Math.max(1, useGame.getState().ladder));
      this.host.setMultiplier(ladder);
      useFsm.getState().send({ type: "SPIN" });
      audio.play("spin");
      await this.wait(120);

      const { outcome, ladderOut } = resolveSpin({
        bet: stake,
        freeSpin: true,
        ladder,
        rng: Math.random,
      });
      this.host.setBoard(outcome.frames[0].grid);
      useFsm.getState().send({ type: "REELS_STARTED" });
      await this.host.spinReels({ duration: this.t(1150), anticipation: false });
      useFsm.getState().send({ type: "REELS_STOPPED" });

      const played = await this.playFrames(outcome.frames, stake, "free", 0);
      useGame.getState().advanceFreeRun(ladderOut);

      if (outcome.scatterCount >= SCATTER_TRIGGER) {
        const extra = retriggerAward(outcome.scatterCount);
        useGame.setState({ freeSpinsLeft: useGame.getState().freeSpinsLeft + extra });
        game.setToast({
          text: `รีทริกเกอร์ +${extra} ฟรีสปิน`,
          detail: `Retrigger +${extra} free spins`,
          tone: "feature",
        });
        audio.play("feature");
      }

      const jackpotPaid = outcome.jackpot ? await this.awardJackpot(outcome.jackpot, stake) : 0;
      const cashWin = Math.max(0, outcome.totalWin - outcome.jackpotWin);
      if (cashWin > 0) useGame.getState().credit(cashWin);
      sessionWin += cashWin + jackpotPaid;

      game.registerRound({
        bet: stake,
        win: cashWin + jackpotPaid,
        mode: "free",
        tumbles: played.tumbles,
        freeSpins: 1,
        topMultiplier: outcome.topMultiplier,
        jackpot: outcome.jackpot,
      });
    }

    const summary = useGame.getState();
    const total = Math.round(sessionWin);
    useGame.setState({ freeSpinsWin: total });
    if (total > 0) {
      useGame.getState().setToast({
        text: `ฟรีสปินจบ: +${total.toLocaleString("en-US")} พอยต์`,
        detail: `Free spins complete · ${total.toLocaleString("en-US")} points`,
        tone: "win",
      });
    }
    summary.endFreeRun();
    audio.switchMusic("base");
    this.finishRound();
  }

  private async awardJackpot(key: JackpotKey, stake: number): Promise<number> {
    const value = useGame.getState().claimJackpot(key);
    this.host.celebrate("jackpot", { jackpot: key, value });
    audio.play("jackpot");
    useGame.setState({
      lastJackpot: { key, value },
      toast: {
        text: `แจ็คพอต ${key.toUpperCase()}! +${value.toLocaleString("en-US")}`,
        detail: `Jackpot ${key.toUpperCase()} · ${value.toLocaleString("en-US")} points`,
        tone: "win",
      },
    });
    await this.wait(2600);
    this.onRound?.({ win: value, mode: useGame.getState().mode, jackpot: key });
    void stake;
    return value;
  }

  private finishRound(): void {
    const fsm = useFsm.getState();
    if (fsm.phase !== "IDLE") fsm.send({ type: "ROUND_COMPLETE" });
    const state = useGame.getState();
    if (state.autoSpins > 0) state.tickAuto();
    this.onRound?.({ win: state.lastWin, mode: state.mode, jackpot: null });
  }
}

/** Convenience for the multiplier badge copy ("x3 · Ladder"). */
export function ladderLabel(value: number): string {
  return multiplierLabel(value);
}
