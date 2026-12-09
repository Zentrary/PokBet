/**
 * Candy Wonderland — reel.
 *
 * One vertical reel with a pooled set of 50 cell sprites. Nothing is created or destroyed while
 * the game is running: the strip is a rolling offset, slots are recycled by modulo, and a cell is
 * only repainted when its symbol actually changes.
 *
 * Geometry: slot k sits at (k - 1) * pitch, so there is always a painted cell ABOVE and BELOW the
 * masked window. That single extra row is what lets the GSAP `back.out(1.5)` landing overshoot
 * without ever exposing a gap.
 *
 * Spinning: `travel += speed * deltaTime` (applied by the Ticker in GameCanvas), wrapped by
 * modulo so the strip is infinite.
 * Stopping: the authoritative column is written into the pool, then the strip is dropped by ~28%
 * of a cell and springs back to zero — a physical landing, never a snap.
 */

import { Container, Graphics, Rectangle } from "pixi.js";
import gsap from "gsap";
import { paintCell, createCellVisual, resizeCellVisual, type CellVisual } from "./art";
import type { SymbolId } from "../lib/math-model";
import type { Cell } from "../lib/tumble-logic";

export const POOL_SIZE = 50;
/** Rows the window shows. */
export const WINDOW_ROWS = 5;

export interface ReelOptions {
  index: number;
  cellSize: number;
  gap: number;
  width: number;
  height: number;
}

export class Reel {
  readonly index: number;
  readonly container = new Container();
  /** The moving part; masked by `maskGraphics`. */
  private strip = new Container();
  private maskGraphics = new Graphics();
  private cells: CellVisual[] = [];
  private slots: { cell: Cell; position: number }[] = [];
  private cellSize: number;
  private gap: number;
  private pitch: number;
  private width: number;
  private height: number;
  private painted: SymbolId[] = [];
  private paintedCoin: number[] = [];
  private paintedSplit: number[] = [];
  private floatTweens: gsap.core.Tween[] = [];
  private idleFloats: gsap.core.Tween[] = [];
  private landingTween: gsap.core.Tween | null = null;
  private lastWindow: Cell[] = [];

  /** Pixels per second while free-spinning. */
  speed = 2400;
  spinning = false;
  /** 0.1 during anticipation, 1 normal. */
  speedFactor = 1;
  /** Continuous scroll offset, wrapped into the strip by `layout()`. */
  private travel = 0;

  constructor(options: ReelOptions) {
    this.index = options.index;
    this.cellSize = options.cellSize;
    this.gap = options.gap;
    this.pitch = options.cellSize + options.gap;
    this.width = options.width;
    this.height = options.height;

    this.maskGraphics.rect(0, 0, this.width, this.height).fill({ color: 0xffffff });
    this.strip.mask = this.maskGraphics;
    this.container.addChild(this.strip, this.maskGraphics);

    for (let i = 0; i < POOL_SIZE; i += 1) {
      const visual = createCellVisual(this.cellSize);
      visual.container.visible = false;
      this.cells.push(visual);
      this.strip.addChild(visual.container);
      this.slots.push({
        cell: { symbol: "PINK", wildMult: 0, split: 1, coin: 0 },
        position: (i - 1) * this.pitch,
      });
    }
  }

  get maskShape(): Rectangle {
    return new Rectangle(0, 0, this.width, this.height);
  }

  /** Called by the ResizeObserver path in GameCanvas. */
  resize(cellSize: number, width: number, height: number, gap: number): void {
    this.cellSize = cellSize;
    this.gap = gap;
    this.pitch = cellSize + gap;
    this.width = width;
    this.height = height;
    this.maskGraphics.clear();
    this.maskGraphics.rect(0, 0, width, height).fill({ color: 0xffffff });
    this.cells.forEach((visual) => resizeCellVisual(visual, cellSize));
    this.painted = [];
    this.paintedCoin = [];
    this.paintedSplit = [];
    this.travel = 0;
    // Re-seed the pool from the last authoritative board so a resize never blanks the grid.
    if (this.lastWindow.length > 0) this.setWindow(this.lastWindow);
  }

  /** Writes an authoritative 5-cell column into the pool at rest (no animation). */
  setWindow(cells: Cell[]): void {
    if (cells.length === 0) return;
    this.lastWindow = cells;
    for (let k = 0; k < POOL_SIZE; k += 1) {
      const row = ((k - 1) % WINDOW_ROWS + WINDOW_ROWS) % WINDOW_ROWS;
      this.slots[k].cell = cells[row] ?? cells[0];
      this.slots[k].position = (k - 1) * this.pitch;
      this.painted[k] = undefined as unknown as SymbolId;
    }
    this.travel = 0;
    this.strip.position.y = 0;
    this.layout();
  }

  /** Pushes every slot's absolute position into its pooled sprite. */
  layout(): void {
    const total = this.pitch * POOL_SIZE;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const slot = this.slots[i];
      const visual = this.cells[i];
      if (!slot || !visual) continue;
      let y = slot.position + this.travel;
      y = ((y % total) + total) % total;
      if (y >= total - this.pitch) y -= total;
      const visible = y > -this.pitch * 2 && y < this.height + this.pitch;
      visual.container.visible = visible;
      if (!visible) continue;
      visual.container.position.set(0, y);
      this.paintSlot(i, visual, slot.cell);
    }
  }

  private paintSlot(index: number, visual: CellVisual, cell: Cell): void {
    if (this.painted[index] === cell.symbol && this.paintedCoin[index] === cell.coin && this.paintedSplit[index] === cell.split) {
      return;
    }
    this.painted[index] = cell.symbol;
    this.paintedCoin[index] = cell.coin;
    this.paintedSplit[index] = cell.split;
    paintCell(visual, cell.symbol, this.cellSize, cell.coin, cell.split);
  }

  /** Advances the free spin by `deltaSeconds`; the Ticker calls this once per frame. */
  tick(deltaSeconds: number): void {
    if (!this.spinning) return;
    const total = this.pitch * POOL_SIZE;
    this.travel = (this.travel + this.speed * this.speedFactor * deltaSeconds) % total;
    this.layout();
  }

  /** Recycles slots that are outside the window with fresh symbols so a spin always scrolls. */
  refill(symbols: SymbolId[]): void {
    if (!this.spinning || symbols.length === 0) return;
    const total = this.pitch * POOL_SIZE;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const y = ((this.slots[i].position + this.travel) % total + total) % total;
      if (y > this.height + this.pitch || y < total - this.pitch) {
        // Slot is either far below the window or just above it: safe to swap its face.
        this.slots[i].cell = { symbol: symbols[i % symbols.length], wildMult: 0, split: 1, coin: 0 };
        this.painted[i] = undefined as unknown as SymbolId;
      }
    }
  }

  startSpin(): void {
    this.landingTween?.kill();
    this.strip.position.y = 0;
    this.spinning = true;
    this.speedFactor = 1;
    // Ramp up rather than jump to full velocity.
    this.speed = 2400 * 0.35;
    gsap.to(this, { speed: 2400, duration: 0.16, ease: "power2.out", overwrite: true });
  }

  /**
   * Lands the reel on `targetCells`.
   *
   * The board is written first, then the strip drops 28% of a cell and GSAP springs it home with
   * `back.out(1.5)`. Because the pool always paints one row above and below the window, the
   * overshoot is filled with real candy instead of an empty seam.
   */
  stopOn(targetCells: Cell[], options: { delay: number; onLanded: () => void; bounce?: boolean }): Promise<void> {
    return new Promise((resolve) => {
      this.spinning = false;
      this.setWindow(targetCells);

      const land = () => {
        this.spinning = false;
        this.layout();
        options.onLanded();
        resolve();
      };

      if (options.bounce === false || targetCells.length === 0) {
        land();
        return;
      }

      this.strip.position.y = this.pitch * 0.28;
      this.landingTween = gsap.to(this.strip.position, {
        y: 0,
        duration: 0.42,
        delay: Math.max(0, options.delay / 1000),
        ease: "back.out(1.5)",
        overwrite: true,
        onComplete: land,
      });
    });
  }

  /** Anticipation: the reel crawls at 0.1x while the rise cue plays. */
  setAnticipation(active: boolean): void {
    this.speedFactor = active ? 0.1 : 1;
  }

  /** Idle float, one GSAP tween per visible row (cheap and staggered). */
  startIdleFloat(enabled: boolean): void {
    this.killIdleFloat();
    if (!enabled) return;
    for (let row = 0; row < WINDOW_ROWS + 1; row += 1) {
      const target = { y: 0 };
      const slotIndex = row + 1;
      const tween = gsap.to(target, {
        y: 5,
        duration: 1.5 + row * 0.13,
        yoyo: true,
        repeat: -1,
        ease: "sine.inOut",
        delay: row * 0.09 + this.index * 0.03,
        onUpdate: () => {
          const visual = this.cells[slotIndex];
          if (visual && visual.container.visible && !this.spinning) {
            visual.container.y = (slotIndex - 1) * this.pitch + target.y;
          }
        },
      });
      this.idleFloats.push(tween);
    }
  }

  killIdleFloat(): void {
    this.idleFloats.forEach((tween) => tween.kill());
    this.idleFloats = [];
  }

  /** Pop animation for winning cells, addressed by window row (0 = top). */
  popRows(rows: number[], onComplete: () => void): void {
    const targets = rows.map((row) => this.cells[row + 1]).filter(Boolean);
    if (targets.length === 0) {
      onComplete();
      return;
    }
    let done = 0;
    targets.forEach((visual, i) => {
      const tween = gsap.to(visual.container.scale, {
        x: 1.2,
        y: 1.2,
        duration: 0.12,
        delay: i * 0.02,
        yoyo: true,
        repeat: 1,
        ease: "quad.out",
        onComplete: () => {
          done += 1;
          if (done === targets.length) onComplete();
        },
      });
      this.floatTweens.push(tween);
    });
  }

  highlightRows(rows: number[], on: boolean): void {
    rows.forEach((row) => {
      const visual = this.cells[row + 1];
      if (visual) visual.aura.visible = on;
    });
  }

  killTweens(): void {
    this.landingTween?.kill();
    this.landingTween = null;
    this.floatTweens.forEach((tween) => tween.kill());
    this.floatTweens = [];
  }

  destroy(): void {
    this.killTweens();
    this.killIdleFloat();
    this.cells.forEach((visual) => visual.container.destroy({ children: true }));
    this.cells = [];
    this.maskGraphics.destroy();
    this.container.destroy({ children: true });
  }
}

/** Builds all six reels into a parent container, spaced by one cell pitch. */
export function createReels(parent: Container, count: number, cellSize: number, gap: number): Reel[] {
  const pitch = cellSize + gap;
  const chain = (rows: number) => rows;
  const reels: Reel[] = [];
  for (let i = 0; i < count; i += 1) {
    const reel = new Reel({
      index: i,
      cellSize,
      gap,
      width: cellSize,
      height: pitch * chain(WINDOW_ROWS) - gap,
    });
    reel.container.position.set(i * pitch, 0);
    parent.addChild(reel.container);
    reels.push(reel);
  }
  return reels;
}

export type { Cell };
