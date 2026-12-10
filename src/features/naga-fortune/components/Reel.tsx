/**
 * Naga Fortune — reel.
 *
 * One vertical reel built from a pool of 40 pre-allocated cell visuals. Nothing is created or
 * destroyed while the game runs: the strip is a rolling offset, slots are recycled by modulo and a
 * face is repainted only when the symbol actually changes.
 *
 * Slot k sits at (k − 1) × pitch, so there is always a painted row above and below the masked
 * window; that is what lets the `back.out(1.6)` landing overshoot without ever showing a seam.
 */

import { Container, Graphics } from "pixi.js";
import gsap from "gsap";
import { createCellVisual, paintCell, resizeCellVisual, type CellVisual } from "./art";
import type { Cell } from "../lib/engine";
import type { SymbolId } from "../lib/math-model";

export const POOL_SIZE = 40;
export const WINDOW_ROWS = 3;

const FALLBACK: Cell = { symbol: "GEM", mult: 0 };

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
  private paintedMult: number[] = [];
  private landingTween: gsap.core.Tween | null = null;
  private popTweens: gsap.core.Tween[] = [];
  private idleTweens: gsap.core.Tween[] = [];
  private lastWindow: Cell[] = [];

  /** Pixels per second at full speed. */
  speed = 2600;
  spinning = false;
  speedFactor = 1;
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
      this.slots.push({ cell: FALLBACK, position: (i - 1) * this.pitch });
    }
  }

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
    this.paintedMult = [];
    this.travel = 0;
    if (this.lastWindow.length > 0) this.setWindow(this.lastWindow);
  }

  /** Writes an authoritative column into the pool at rest. */
  setWindow(cells: Cell[]): void {
    if (cells.length === 0) return;
    this.lastWindow = cells;
    for (let k = 0; k < POOL_SIZE; k += 1) {
      const row = (((k - 1) % WINDOW_ROWS) + WINDOW_ROWS) % WINDOW_ROWS;
      this.slots[k].cell = cells[row] ?? cells[0];
      this.slots[k].position = (k - 1) * this.pitch;
      this.painted[k] = undefined as unknown as SymbolId;
      this.paintedMult[k] = -1;
    }
    this.travel = 0;
    this.strip.position.y = 0;
    this.layout();
  }

  private layout(): void {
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
    const mult = cell.mult || 0;
    if (this.painted[index] === cell.symbol && this.paintedMult[index] === mult) return;
    this.painted[index] = cell.symbol;
    this.paintedMult[index] = mult;
    paintCell(visual, cell.symbol, this.cellSize, mult);
  }

  tick(deltaSeconds: number): void {
    if (!this.spinning) return;
    const total = this.pitch * POOL_SIZE;
    this.travel = (this.travel + this.speed * this.speedFactor * deltaSeconds) % total;
    this.layout();
  }

  /** Recycles off-window faces while spinning so the strip never looks frozen. */
  refill(symbols: SymbolId[]): void {
    if (!this.spinning || symbols.length === 0) return;
    const total = this.pitch * POOL_SIZE;
    for (let i = 0; i < POOL_SIZE; i += 1) {
      const y = (((this.slots[i].position + this.travel) % total) + total) % total;
      if (y > this.height + this.pitch || y < total - this.pitch) {
        this.slots[i].cell = { symbol: symbols[i % symbols.length], mult: 0 };
        this.painted[i] = undefined as unknown as SymbolId;
        this.paintedMult[i] = -1;
      }
    }
  }

  startSpin(): void {
    this.landingTween?.kill();
    this.strip.position.y = 0;
    this.spinning = true;
    this.speedFactor = 1;
    this.speed = 2600 * 0.3;
    gsap.to(this, { speed: 2600, duration: 0.18, ease: "power2.out", overwrite: true });
  }

  /** Lands on `targetCells`, dropping a quarter of a cell and springing home. */
  stopOn(
    targetCells: Cell[],
    options: { delay: number; onLanded: () => void; bounce?: boolean },
  ): Promise<void> {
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

      this.strip.position.y = this.pitch * 0.26;
      this.landingTween = gsap.to(this.strip.position, {
        y: 0,
        duration: 0.4,
        delay: Math.max(0, options.delay / 1000),
        ease: "back.out(1.6)",
        overwrite: true,
        onComplete: land,
      });
    });
  }

  /**
   * Drops the freshly refilled column in from above the mask. Only the strip moves, so the window
   * itself never shifts and no gap is ever exposed.
   */
  dropIn(duration: number): Promise<void> {
    return new Promise((resolve) => {
      this.landingTween?.kill();
      this.strip.position.y = -this.pitch * 0.95;
      this.landingTween = gsap.to(this.strip.position, {
        y: 0,
        duration: Math.max(0.12, duration),
        ease: "bounce.out",
        overwrite: true,
        onComplete: resolve,
      });
    });
  }

  setAnticipation(active: boolean): void {
    this.speedFactor = active ? 0.11 : 1;
  }

  startIdleFloat(enabled: boolean): void {
    this.killIdleFloat();
    if (!enabled) return;
    for (let row = 0; row < WINDOW_ROWS + 1; row += 1) {
      const target = { y: 0 };
      const slotIndex = row + 1;
      const tween = gsap.to(target, {
        y: 4,
        duration: 1.6 + row * 0.14,
        yoyo: true,
        repeat: -1,
        ease: "sine.inOut",
        delay: row * 0.1 + this.index * 0.04,
        onUpdate: () => {
          const visual = this.cells[slotIndex];
          if (visual && visual.container.visible && !this.spinning) {
            visual.container.y = (slotIndex - 1) * this.pitch + target.y;
          }
        },
      });
      this.idleTweens.push(tween);
    }
  }

  killIdleFloat(): void {
    this.idleTweens.forEach((tween) => tween.kill());
    this.idleTweens = [];
  }

  /** Pops a single window row (0 = top). */
  popRow(row: number, onComplete?: () => void): void {
    const visual = this.cells[row + 1];
    if (!visual) {
      onComplete?.();
      return;
    }
    const tween = gsap.to(visual.container.scale, {
      x: 1.18,
      y: 1.18,
      duration: 0.12,
      yoyo: true,
      repeat: 1,
      ease: "quad.out",
      onComplete,
    });
    this.popTweens.push(tween);
  }

  setHighlight(row: number, on: boolean): void {
    const visual = this.cells[row + 1];
    if (visual) visual.aura.visible = on;
  }

  clearHighlights(): void {
    this.cells.forEach((visual) => {
      visual.aura.visible = false;
    });
  }

  killTweens(): void {
    this.landingTween?.kill();
    this.landingTween = null;
    this.popTweens.forEach((tween) => tween.kill());
    this.popTweens = [];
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

/** Builds `count` reels side by side into a parent container. */
export function createReels(
  parent: Container,
  count: number,
  cellSize: number,
  gap: number,
): Reel[] {
  const pitch = cellSize + gap;
  const reels: Reel[] = [];
  for (let i = 0; i < count; i += 1) {
    const reel = new Reel({
      index: i,
      cellSize,
      gap,
      width: cellSize,
      height: pitch * WINDOW_ROWS - gap,
    });
    reel.container.position.set(i * pitch, 0);
    parent.addChild(reel.container);
    reels.push(reel);
  }
  return reels;
}
