"use client";

/**
 * Candy Wonderland — the HTML reel board.
 *
 * This is what the player sees when the Pixi stage cannot draw. It is not a placeholder: it is a
 * real 6x5 reel window driven by the same `publishBoard` calls as the GPU path, so spins, tumbles,
 * wins and free spins all show up. Rendered with plain divs and emoji glyphs, it needs no WebGL,
 * no Canvas2D and no image files, which is what makes the cabinet genuinely playable on the
 * devices that previously got "Reels paused on this device".
 */

import { useEffect, useState } from "react";
import { currentBoard, subscribeBoard } from "./board-bridge";
import type { Cell } from "../lib/tumble-logic";
import type { SymbolId } from "../lib/math-model";

const COLS = 6;
const ROWS = 5;

interface Glyph {
  emoji: string;
  label: string;
  labelTh: string;
  /** Tailwind classes for the tile plate. */
  tile: string;
}

/**
 * One glyph per symbol, chosen to read at 40px on a phone. The emoji carries the silhouette and
 * the plate gradient carries the candy palette, so a BEAR never looks like a TRUFFLE at a glance.
 */
const GLYPHS: Record<SymbolId, Glyph> = {
  BEAR: { emoji: "🧸", label: "Gummy bear", labelTh: "หมีกัมมี่", tile: "from-violet-400/80 to-purple-600/80 ring-violet-200/60" },
  TRUFFLE: { emoji: "🍫", label: "Truffle", labelTh: "ช็อกโกแลต", tile: "from-amber-700/80 to-amber-900/80 ring-amber-300/50" },
  LOLLIPOP: { emoji: "🍭", label: "Lollipop", labelTh: "อมยิ้ม", tile: "from-pink-300/85 to-rose-500/85 ring-pink-100/60" },
  JELLY: { emoji: "🫐", label: "Jelly bean", labelTh: "เยลลี่บีน", tile: "from-sky-300/85 to-blue-500/85 ring-sky-100/60" },
  STRIPED: { emoji: "🍬", label: "Candy cane", labelTh: "ลูกกวาดลายทาง", tile: "from-rose-100/90 to-rose-300/90 ring-white/70" },
  LAYER: { emoji: "🍯", label: "Honeycomb", labelTh: "รังผึ้งน้ำผึ้ง", tile: "from-yellow-200/90 to-amber-400/90 ring-yellow-100/70" },
  PINK: { emoji: "🍩", label: "Donut", labelTh: "โดนัท", tile: "from-pink-200/90 to-fuchsia-400/90 ring-pink-100/70" },
  WILD: { emoji: "🌈", label: "Wild", labelTh: "ไวลด์", tile: "from-cyan-300/85 to-indigo-500/85 ring-white/75" },
  SCATTER: { emoji: "⭐", label: "Scatter", labelTh: "สแคตเตอร์", tile: "from-yellow-300/90 to-orange-500/90 ring-yellow-100/80" },
  COIN: { emoji: "🪙", label: "Coin", labelTh: "เหรียญ", tile: "from-yellow-200/90 to-amber-500/90 ring-yellow-100/70" },
  MYSTERY: { emoji: "🎁", label: "Mystery", labelTh: "กล่องปริศนา", tile: "from-indigo-300/85 to-purple-600/85 ring-indigo-100/70" },
};

/** A single tile. Kept dumb so a board of 30 costs almost nothing to re-render. */
function Tile({ symbol }: { symbol: SymbolId }) {
  const glyph = GLYPHS[symbol] ?? GLYPHS.MYSTERY;
  return (
    <div
      className={`grid aspect-square place-items-center rounded-[14px] bg-gradient-to-br ${glyph.tile} ring-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]`}
    >
      <span className="text-[clamp(16px,4.2vw,34px)] leading-none drop-shadow-[0_2px_3px_rgba(0,0,0,0.28)]">
        {glyph.emoji}
      </span>
    </div>
  );
}

export default function DomBoard({ th }: { th: boolean }) {
  const [board, setBoard] = useState<Cell[][]>(() => currentBoard());

  useEffect(() => {
    // `publishBoard` only fires on a change, so seed from the current board on the next tick
    // (React 19 forbids setting state synchronously inside an effect body) and then subscribe.
    const seed = window.setTimeout(() => setBoard(currentBoard()), 0);
    const off = subscribeBoard(setBoard);
    return () => {
      window.clearTimeout(seed);
      off();
    };
  }, []);

  return (
    <div
      className="grid h-full w-full place-items-center p-2 sm:p-4"
      role="img"
      aria-label={th ? "วงล้อเกมแคนดี้ วันเดอร์แลนด์" : "Candy Wonderland reels"}
    >
      <div className="w-full max-w-[640px] rounded-[26px] border border-white/60 bg-white/35 p-2 shadow-[0_18px_50px_-20px_rgba(122,18,64,0.55)] backdrop-blur-sm sm:p-3">
        <div className="grid grid-cols-6 gap-[3px] sm:gap-1.5">
          {Array.from({ length: COLS * ROWS }, (_, index) => {
            const col = index % COLS;
            const row = Math.floor(index / COLS);
            const symbol: SymbolId = board[col]?.[row]?.symbol ?? "MYSTERY";
            return <Tile key={index} symbol={symbol} />;
          })}
        </div>
      </div>
    </div>
  );
}
