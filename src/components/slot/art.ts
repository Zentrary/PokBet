import type { SymbolId } from "@/lib/slot/types";
export const GLYPHS: Record<SymbolId, string> = {
  "10": "10",
  J: "J",
  Q: "Q",
  K: "K",
  A: "A",
  Snake: "≈",
  Jaguar: "◆",
  Eagle: "羽",
  Mask: "W",
  Sun: "☀",
  Coin: "●",
};
export const COLOURS: Record<SymbolId, string> = {
  "10": "#58c8b1",
  J: "#69b99c",
  Q: "#a989db",
  K: "#e19b54",
  A: "#d4af37",
  Snake: "#00a86b",
  Jaguar: "#d6ad49",
  Eagle: "#e2d3aa",
  Mask: "#d4af37",
  Sun: "#ffc652",
  Coin: "#ecc760",
};
/** Original vector symbols. No requests to external image hosts or stock-art URLs. */
export function symbolSvg(symbol: SymbolId): string {
  const paths: Partial<Record<SymbolId, string>> = {
    Snake:
      '<path d="M38 83C5 50 40 16 66 33c30 20-17 25-18 38-1 13 26 20 34 3" fill="none" stroke="#00a86b" stroke-width="14"/><path d="m76 23 16 15-21 8-13-14Z" fill="url(#gold)"/><circle cx="82" cy="34" r="3" fill="#171717"/>',
    Jaguar:
      '<path d="m20 35 3-22 24 14h12l21-14 3 22 7 20-17 35H37L12 55Z" fill="url(#gold)"/><path d="m25 47 20 7-9 9Zm50 0-20 7 9 9Z" fill="#1c1c1c"/><path d="m44 70 12-1 8 9-14 10-12-10Z" fill="#1c1c1c"/><path d="M37 31v10m27-10v10M26 66l7 4m44-4-7 4" stroke="#755018" stroke-width="5"/>',
    Eagle:
      '<path d="M50 30 19 13 6 32l30 13L9 41l5 19 25 1-12 20 22-8 21 17-3-29 25-1 3-19-27 5 26-16-9-17-27 19Z" fill="url(#gold)"/><path d="m45 36 15-6 13 10-15 7-7 20Z" fill="#00a86b"/><circle cx="58" cy="37" r="3" fill="#1c1c1c"/>',
    Mask: '<path d="M24 14h52l14 18-8 50-32 16-32-16-8-50Z" fill="url(#gold)"/><path d="M30 29h40l7 34-27 18-27-18Z" fill="#007b50"/><path d="m27 43 20 4-8 13Zm46 0-20 4 8 13Z" fill="#151a17"/><path d="M43 67h14M50 45v16" stroke="#d4af37" stroke-width="5"/><text x="50" y="94" text-anchor="middle" fill="#1c1c1c" font-size="14" font-weight="bold">WILD</text>',
    Sun: '<path d="m50 4 8 16 17-8 1 19 19 4-12 15 12 15-19 5-1 18-17-8-8 16-8-16-17 8-1-18-19-5 12-15L5 35l19-4 1-19 17 8Z" fill="url(#gold)"/><circle cx="50" cy="50" r="25" fill="#754316" stroke="#ffdd79" stroke-width="4"/><path d="M39 43h4m14 0h4M38 58l12 7 12-7" stroke="#ffdd79" stroke-width="5"/><text x="50" y="97" text-anchor="middle" fill="#ffdd79" font-size="10">SCATTER</text>',
    Coin: '<circle cx="50" cy="50" r="41" fill="url(#gold)" stroke="#fff0a6" stroke-width="3"/><circle cx="50" cy="50" r="31" fill="none" stroke="#8c5b08" stroke-width="5" stroke-dasharray="6 4"/><path d="m50 25 20 25-20 25-20-25Z" fill="#00a86b"/><circle cx="50" cy="50" r="9" fill="#e9ca72"/>',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 100 104"><defs><linearGradient id="gold" x2=".8" y2="1"><stop stop-color="#fff0a6"/><stop offset=".4" stop-color="#d4af37"/><stop offset="1" stop-color="#b8860b"/></linearGradient></defs>${paths[symbol] ?? `<text x="50" y="78" text-anchor="middle" font-family="Georgia,serif" font-size="76" font-weight="900" stroke="#1c1c1c" stroke-width="2" fill="${COLOURS[symbol]}">${symbol}</text>`}</svg>`;
}
