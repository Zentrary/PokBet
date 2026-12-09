/**
 * Candy Wonderland — round orchestrator.
 *
 * The reels, the FSM and the renderer never talk to each other directly. They all talk to this
 * controller, which owns the timeline of one round:
 *
 *   spin() -> IDLE | SPIN_REQUESTED
 *   REELS_SPINNING -> REELS_STOPPING (sequential, 150ms apart)
 *   EVALUATING_WINS -> TUMBLE_ACTIVE (one step per cascade) -> IDLE
 *   FEATURE_TRIGGER (free spins / pick / wheel) -> back to IDLE
 *
 * All numbers are produced up-front by the pure engine, then *replayed* with animation. That is
 * the only way to guarantee the animation can never disagree with the payout.
 */

import { audio } from "./audio-manager";
import { spinRound, type Cell, type RoundResult, type CascadeStep } from "./tumble-logic";
import {
  FEATURE_BUY_COST_X,
  runtimeConfig,
  type RtpVariantKey,
  type SymbolId,
} from "./math-model";
import { canTransition, useFsm, useGame, type Phase } from "./fsm";

export interface ControllerHost {
  /** Push a whole column of cells into the reel window. */
  setReelWindow: (columns: Cell[][]) => void;
  /** Spin the given reels for `durationMs`, then settle on the result. */
  spinReels: (options: {
    columns: Cell[][];
    startDelayMs: number;
    spinMs: number;
    stopDelayMs: number;
    anticipationReels?: number[];
    onStop?: (reel: number) => void;
    onAnticipation?: (active: boolean) => void;
  }) => Promise<void>;
  /** Highlight and pop a set of winning cells (col,row), then resolve. */
  playWins: (cells: { col: number; row: number }[], totalX: number) => Promise<void>;
  /** Drop the board after a tumble step; resolves once the new board has physically landed. */
  playTumble: (columns: Cell[][], removed: { col: number; row: number }[]) => Promise<void>;
  /** Full-screen win banner. */
  showWin: (amount: number, x: number) => Promise<void>;
  /** One-shot confetti burst for big wins. */
  celebrate: (tier: "big" | "mega" | "epic" | "max") => void;
  /** Show / hide the anticipation glow over the reels. */
  setAnticipation: (active: boolean) => void;
}

export interface ControllerOptions {
  host: ControllerHost;
  /** Called after every settled board so React can mirror the grid (paytable / debug). */
  onBoard?: (columns: Cell[][]) => void;
  onRound?: (result: RoundResult) => void;
}

const STOP_GAP_MS = 150;

const TIMER = typeof window !== "undefined" ? window : globalThis;

/** Resolves after `ms`; uses the global timer so the engine also runs headless (tests, workers). */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    TIMER.setTimeout(resolve, Math.max(0, ms));
  });
}

export class GameController {
  private host: ControllerHost;
  private options: ControllerOptions;
  private running = false;
  private cancelled = false;
  private roundSerial = 0;
  private lastFreeResult: RoundResult | null = null;

  constructor(options: ControllerOptions) {
    this.host = options.host;
    this.options = options;
  }

  get isRunning(): boolean {
    return this.running;
  }

  private phase(): Phase {
    return useFsm.getState().phase;
  }

  private send(event: Parameters<ReturnType<typeof useFsm.getState>["send"]>[0]): Phase {
    const next = useFsm.getState().send(event);
    return next;
  }

  cancel(): void {
    this.cancelled = true;
    this.running = false;
    useFsm.getState().send({ type: "ABORT" });
  }

  /** Paid spin. Returns the completed round for callers that need it (auto-spin, tests). */
  async spin(): Promise<RoundResult | null> {
    if (this.running) return null;
    const game = useGame.getState();
    const cost = game.ante ? Math.round(game.bet * 1.25 * 100) / 100 : game.bet;
    if (!game.debit(cost)) {
      audio.play("error");
      useGame.getState().setToast({ text: "Not enough candy credits. Top up to keep spinning.", tone: "info" });
      return null;
    }
    game.rollJackpots(cost);
    return this.runRound({ stake: cost, mode: "base" });
  }

  /** Bonus buy: debits 100x bet and plays the free-spins round immediately. */
  async buyFreeSpins(): Promise<RoundResult | null> {
    if (this.running) return null;
    this.lastFreeResult = null;
    const game = useGame.getState();
    const price = Math.round(game.bet * FEATURE_BUY_COST_X * 100) / 100;
    if (!game.debit(price)) {
      audio.play("error");
      useGame.getState().setToast({ text: "The bonus buy needs a bigger candy balance.", tone: "info" });
      return null;
    }
    game.rollJackpots(price);
    useGame.getState().closeModal();
    audio.play("jackpot");
    const config = runtimeConfig("bonusBuy", game.ante, 1);
    const awarded = 10;
    useGame.getState().startFreeRun(awarded);
    audio.switchMusic("free");
    await sleep(420);
    useGame.getState().setMode("buy");
    this.running = true;
    try {
      await this.playFreeSpinChain(awarded, config, game.bet);
    } finally {
      this.running = false;
    }
    return this.lastFreeResult;
  }

  /** The single round pipeline, shared by base spins and free spins. */
  private async runRound(input: {
    stake: number;
    mode: "base" | "free";
    config?: ReturnType<typeof runtimeConfig>;
    freeSpinIndex?: number;
    freeTotal?: number;
  }): Promise<RoundResult | null> {
    this.running = true;
    this.cancelled = false;
    this.roundSerial += 1;
    const game = useGame.getState();
    const config =
      input.config ?? runtimeConfig(game.variant as RtpVariantKey, game.ante, 1);
    const turbo = game.turbo;
    const bet = game.bet;

    const nextPhase = this.send({ type: "SPIN", free: input.mode === "free" });
    if (nextPhase !== "SPIN_REQUESTED") {
      this.running = false;
      return null;
    }

    const spotlightRoll = Math.random();
    const useSpotlight =
      input.mode === "base" && config.enabled.has(33) && spotlightRoll < config.spotlightChance;
    const payingPool: SymbolId[] = ["BEAR", "TRUFFLE", "LOLLIPOP", "JELLY", "STRIPED", "LAYER", "PINK", "WILD"];
    const spotlightSymbol = useSpotlight
      ? payingPool[Math.floor(Math.random() * payingPool.length)]
      : null;
    const spotlightMultiplier = useSpotlight ? [2, 3, 5][Math.floor(Math.random() * 3)] : 1;
    if (spotlightSymbol) {
      useGame.getState().setSpotlight({ symbol: spotlightSymbol, multiplier: spotlightMultiplier });
    }

    const rolls = [Math.random(), Math.random(), Math.random(), Math.random()];
    const result = spinRound({
      bet,
      config,
      rolls,
      mode: input.mode,
      seed: this.roundSerial * 2654435761 + Math.floor(Math.random() * 1e6),
      freeLadder: input.mode === "free" ? useGame.getState().freeLadder : 1,
      spotlightSymbol,
      spotlightMultiplier,
    });

    this.options.onRound?.(result);
    useGame.getState().setScatters(result.scatterCount);

    const startDelay = turbo ? 60 : 120;
    const spinMs = input.mode === "free" ? (turbo ? 320 : 620) : turbo ? 380 : 820;
    const stopDelay = turbo ? 60 : STOP_GAP_MS;

    const firstGrid = result.steps[0]?.grid ?? result.grid;
    const anticipation = this.computeAnticipation(firstGrid);

    this.host.setReelWindow(firstGrid);
    this.send({ type: "REELS_STARTED" });
    audio.play("spin");
    if (anticipation.length > 0) {
      this.host.setAnticipation(true);
      audio.duck(true);
      audio.scheduleRiser(turbo ? 0.6 : 1.5);
      this.send({ type: "REELS_STOPPED" });
      audio.play("scatter");
    }

    let stoppedCount = 0;
    await this.host.spinReels({
      columns: firstGrid,
      startDelayMs: startDelay,
      spinMs,
      stopDelayMs: stopDelay,
      anticipationReels: anticipation,
      onAnticipation: (active) => {
        this.host.setAnticipation(active);
        audio.duck(active);
      },
      onStop: (reel) => {
        stoppedCount += 1;
        audio.scheduleReelStop(0, reel);
        if (navigator.vibrate) navigator.vibrate(8);
        if (stoppedCount === firstGrid.length) useFsm.getState().send({ type: "REELS_STOPPED" });
      },
    });
    this.host.setAnticipation(false);
    audio.duck(false);
    this.options.onBoard?.(firstGrid);

    if (result.scatterCount >= 3) audio.play("scatter");

    // Cascade replay. The FSM walks REELS_STOPPING -> EVALUATING_WINS -> TUMBLE_ACTIVE per step.
    for (let stepIndex = 0; stepIndex < result.steps.length; stepIndex += 1) {
      const step: CascadeStep = result.steps[stepIndex];
      const hasWin = step.wins.length > 0;

      if (stepIndex === 0) {
        this.send({ type: "REELS_STOPPED" });
      } else {
        this.send({ type: "TUMBLE_DONE", hasWins: true });
      }
      this.send({ type: "EVALUATION_DONE", hasWins: hasWin });
      this.options.onBoard?.(step.grid);
      this.host.setReelWindow(step.grid);

      if (step.mysteryReveal) await sleep(turbo ? 120 : 260);
      if (!hasWin) break;

      const stepX = input.stake > 0 ? step.stepWin / input.stake : 0;
      await this.host.playWins(step.removed, stepX);
      const nextStep = result.steps[stepIndex + 1];
      if (!nextStep) break;
      this.send({ type: "TUMBLE_START" });
      await this.host.playTumble(nextStep.grid, step.removed);
      this.host.setReelWindow(nextStep.grid);
      audio.play("cascade");
    }

    const totalX = input.stake > 0 ? result.totalWin / input.stake : 0;
    if (result.totalWin > 0) {
      audio.play(totalX >= 40 ? "bigWin" : "win", 1 + Math.min(0.5, totalX / 200));
      await this.host.showWin(result.totalWin, totalX);
      if (totalX >= 40) this.host.celebrate(totalX >= 500 ? "epic" : totalX >= 100 ? "mega" : "big");
    }

    if (input.mode === "free") {
      useGame.getState().addFreeWin(result.totalWin, result.ladderPeak);
      this.lastFreeResult = result;
    }

    // Features resolve after the board has paid.
    if (result.freeSpinsAwarded > 0 && input.mode === "base") {
      this.send({ type: "FEATURE_START" });
      audio.switchMusic("free");
      useGame.getState().startFreeRun(result.freeSpinsAwarded);
      await this.playFreeSpinChain(result.freeSpinsAwarded, config, bet);
    }

    if (result.pendingPick) {
      this.send({ type: "FEATURE_START" });
      useGame.getState().seedBoards();
      useGame.getState().openModal("pick");
      await sleep(turbo ? 300 : 700);
    }

    if (result.pendingWheel) {
      this.send({ type: "FEATURE_START" });
      useGame.getState().setWheelSlice(result.wheelSlice);
      useGame.getState().openModal("wheel");
      await sleep(turbo ? 300 : 700);
    }

    if (result.jackpot) {
      const value = useGame.getState().awardJackpot(result.jackpot);
      audio.play("jackpot");
      useGame.getState().setToast({ text: `${result.jackpot.toUpperCase()} JACKPOT +${value.toFixed(2)}`, tone: "win" });
    }

    if (input.mode === "base") {
      useGame.getState().credit(result.totalWin);
      useGame.getState().registerRound({
        bet,
        win: result.totalWin,
        features: result.features.map((f) => f.label),
        freeSpinsTriggered: result.freeSpinsAwarded > 0 ? 1 : 0,
        tumbles: result.tumbleCount,
      });
    }

    if (result.totalWin > 0 && result.features.some((f) => f.id === 19) && input.mode === "base") {
      useGame.getState().openModal("gamble");
    }

    this.send({ type: "ROUND_COMPLETE" });
    this.running = false;
    if (useGame.getState().freeSpinsLeft === 0) audio.switchMusic("base");
    return result;
  }

  private async playFreeSpinChain(awarded: number, config: ReturnType<typeof runtimeConfig>, bet: number): Promise<void> {
    // The chain replays whole rounds, so the FSM must be at rest before the first spin. When the
    // chain is bought directly there is no prior round to end.
    if (useFsm.getState().phase !== "IDLE") this.send({ type: "ROUND_COMPLETE" });
    let remaining = awarded;
    let index = 0;
    while (remaining > 0 && !this.cancelled) {
      useGame.getState().setFreeSpinsLeft(remaining);
      await sleep(360);
      const result = await this.runRound({
        stake: bet,
        mode: "free",
        config,
        freeSpinIndex: index,
        freeTotal: awarded,
      });
      if (!result) break;
      remaining = Math.max(0, remaining - 1);
      if (result.retriggers > 0) {
        remaining += result.retriggers;
        useGame.getState().setToast({ text: `+${result.retriggers} free spins`, tone: "win" });
      }
      index += 1;
    }
    const total = useGame.getState().freeSpinsTotalWin;
    useGame.getState().endFreeRun();
    useGame.getState().credit(total);
    useGame.getState().registerRound({
      bet,
      win: total,
      features: ["Free Spins"],
      freeSpinsTriggered: 0,
      tumbles: 0,
    });
    useGame.getState().openModal("freeSpins");
    audio.switchMusic("base");
  }

  /** Anticipation lights up when 3+ scatters are visible on reels 1-4. */
  private computeAnticipation(columns: Cell[][]): number[] {
    let scatters = 0;
    const reelsWithScatter: number[] = [];
    for (let col = 0; col < 4; col += 1) {
      const hit = columns[col]?.some((cell) => cell.symbol === "SCATTER");
      if (hit) {
        scatters += 1;
        reelsWithScatter.push(col);
      }
    }
    if (scatters < 3) return [];
    return [4, 5].filter((reel) => reel < columns.length);
  }

  /** Auto-spin driver used by SlotUI; resolves when the batch ends or the player stops it. */
  async autoSpin(): Promise<void> {
    const state = useGame.getState();
    if (state.isFreeRun) return;
    let guard = 0;
    while (useGame.getState().autoSpins > 0 && guard < 200 && !this.cancelled) {
      guard += 1;
      const before = useFsm.getState().phase;
      if (before !== "IDLE" && before !== "FEATURE_TRIGGER") break;
      const result = await this.spin();
      useGame.getState().tickAuto();
      if (!result) break;
      if (result.freeSpinsAwarded > 0 && useGame.getState().autoStopOnFeature) {
        useGame.getState().setAuto(0);
        break;
      }
      await sleep(220);
    }
    useGame.getState().setAuto(0);
  }

  /** Gamble: coin flip doubles the last win. Capped at 5 flips by the UI. */
  gamble(flips: number): { won: boolean; amount: number } {
    const state = useGame.getState();
    const stake = state.lastWin;
    if (stake <= 0 || flips >= 5) return { won: false, amount: 0 };
    const won = Math.random() < 0.5;
    if (won) {
      const payout = stake;
      useGame.getState().credit(payout);
      audio.play("win", 1.2);
      return { won: true, amount: Math.round(payout * 100) / 100 };
    }
    useGame.getState().debit(Math.min(stake, useGame.getState().balance));
    audio.play("error");
    return { won: false, amount: 0 };
  }

  /** Used by the buy-feature confirmation modal to price the purchase. */
  price(): number {
    return Math.round(useGame.getState().bet * FEATURE_BUY_COST_X * 100) / 100;
  }

  /** Safety helper for UI code that wants to know whether a spin button may act. */
  canAct(): boolean {
    const phase = this.phase();
    return !this.running && canTransition(phase, "SPIN_REQUESTED");
  }
}
