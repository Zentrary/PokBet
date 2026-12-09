import { describe, expect, it } from "vitest";
import type { Cell } from "../../src/features/candy-wonder/lib/tumble-logic";
import type { SymbolId } from "../../src/features/candy-wonder/lib/math-model";
import { currentBoard, publishBoard, subscribeBoard } from "../../src/features/candy-wonder/components/board-bridge";

function board(symbol: SymbolId): Cell[][] {
  return Array.from({ length: 6 }, () =>
    Array.from({ length: 5 }, () => ({ symbol, wildMult: 0, split: 1, coin: 0 })),
  );
}

describe("candy-wonder board bridge", () => {
  it("keeps the last published board so a late-mounting fallback paints immediately", () => {
    const next = board("BEAR");
    publishBoard(next);
    expect(currentBoard()).toBe(next);
  });

  it("notifies every subscriber on publish, and stops after unsubscribe", () => {
    const seen: SymbolId[][] = [];
    const off = subscribeBoard((b) => seen.push(b[0].map((c) => c.symbol)));

    publishBoard(board("TRUFFLE"));
    publishBoard(board("LOLLIPOP"));
    expect(seen).toEqual([
      Array(5).fill("TRUFFLE"),
      Array(5).fill("LOLLIPOP"),
    ]);

    off();
    publishBoard(board("JELLY"));
    expect(seen).toHaveLength(2);
  });

  it("holds both a full 6x5 window and per-cell metadata through the bridge", () => {
    const next = board("COIN");
    next[2][3] = { symbol: "COIN", wildMult: 0, split: 1, coin: 12 };
    publishBoard(next);
    const back = currentBoard();
    expect(back).toHaveLength(6);
    expect(back[0]).toHaveLength(5);
    expect(back[2][3].coin).toBe(12);
  });
});
