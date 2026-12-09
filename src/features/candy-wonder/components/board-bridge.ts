"use client";

/**
 * Candy Wonderland — the board bridge.
 *
 * The Pixi stage is a *view* of the round data, not the owner of it. When a device cannot
 * rasterise Pixi at all (no WebGL, no Canvas2D, a locked-down in-app browser, a lost GPU
 * context), the round still has to be visible — otherwise the player is asked to spin a
 * cabinet whose reels are a blank rectangle.
 *
 * Both hosts (`GameCanvas`'s Pixi host and its headless fallback) publish the board they were
 * told to show here. `DomBoard` subscribes and renders it as ordinary HTML, so the same round
 * looks and behaves the same whether the pixels come from a GPU or from the DOM.
 */

import type { Cell } from "../lib/tumble-logic";

export type BoardListener = (board: Cell[][]) => void;

let current: Cell[][] = [];
const listeners = new Set<BoardListener>();

/** Publishes a new board. Called from `setReelWindow`, so it covers every spin and tumble. */
export function publishBoard(board: Cell[][]): void {
  current = board;
  listeners.forEach((listener) => listener(board));
}

/** The last published board; lets a late-mounting `DomBoard` paint immediately. */
export function currentBoard(): Cell[][] {
  return current;
}

export function subscribeBoard(listener: BoardListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
