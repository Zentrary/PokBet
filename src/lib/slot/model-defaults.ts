import type { SymbolId } from "./types";
export const PAYTABLE: Record<SymbolId, readonly [number, number, number]> = {
  "10": [3, 8, 20],
  J: [4, 10, 25],
  Q: [5, 12, 30],
  K: [6, 15, 40],
  A: [8, 20, 60],
  Snake: [12, 40, 120],
  Jaguar: [20, 80, 300],
  Eagle: [30, 150, 800],
  Mask: [30, 150, 800],
  Sun: [0, 0, 0],
  Coin: [0, 0, 0],
};
