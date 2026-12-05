"use client";

/**
 * Shared frame for the fortune shelf stages.
 *
 * Every one of the thirteen cabinets is a lit 3D stage with the same anatomy:
 * a coloured key light from above, the existing accessible ResultBanner, a HUD
 * strip the game fills in, the board itself, and a canvas FX layer on top. This
 * wrapper keeps that anatomy identical so the shelf feels like one product
 * instead of thirteen experiments.
 */

import { useEffect, useMemo } from "react";
import { createFx, ArcadeFx, Spotlight, type FxEngine } from "@/components/arcade-fx";
import { ResultBanner } from "@/components/result-banner";
import { cn, fmt } from "@/lib/utils";

export type Outcome = { won: boolean; text: string; sub?: string } | null;

/** One particle engine per stage, with slow ambient motes in the board's colour. */
export function useStageFx(accent: string): FxEngine {
  const fx = useMemo(() => createFx(), []);
  useEffect(() => {
    fx.setAmbient(accent, 24);
    return () => fx.setAmbient(null);
  }, [fx, accent]);
  return fx;
}

export function FortuneStage({
  accent,
  banner,
  hud,
  children,
  fx,
  footer,
  minH = "min-h-[25rem] sm:min-h-[29rem]",
  className,
}: {
  accent: string;
  banner: Outcome;
  hud?: React.ReactNode;
  children: React.ReactNode;
  fx: FxEngine;
  footer?: React.ReactNode;
  minH?: string;
  className?: string;
}) {
  return (
    <div
      className={cn("relative flex flex-col overflow-hidden px-3 py-4 sm:px-5 sm:py-5", minH, className)}
      style={{ ["--stage-accent" as string]: accent }}
    >
      <Spotlight color={accent} />
      <ResultBanner mobileLast won={banner ? banner.won : null} text={banner?.text ?? ""} sub={banner?.sub} />
      {hud && <div className="relative z-10 mb-2 flex flex-wrap items-center justify-between gap-2">{hud}</div>}
      <div className="relative z-10 flex min-h-0 flex-1 items-center justify-center">{children}</div>
      {footer && <div className="relative z-10 mt-2">{footer}</div>}
      <ArcadeFx fx={fx} />
    </div>
  );
}

/**
 * Banner copy for a round: a full win, a partial return (0.1×–0.9×), or nothing.
 * `label` is the prize just revealed ("10×", "Diamond", "Horse #2"). Everything
 * is floor()-ed the same way the server pays, so the banner never promises a
 * point the wallet did not get.
 */
export function outcomeFor({
  th,
  stake,
  payout,
  label,
  partialLabel,
}: {
  th: boolean;
  stake: number;
  payout: number;
  label: string;
  partialLabel?: string;
}): Outcome {
  if (payout > stake) {
    return {
      won: true,
      text: th ? `ได้ ${label}!` : `${label}!`,
      sub: `+${fmt(payout - stake)} ${th ? "พอยต์" : "pts"}`,
    };
  }
  if (payout > 0) {
    return {
      won: false,
      text: partialLabel ?? label,
      sub: `${th ? "คืน" : "Return"} ${fmt(payout)} ${th ? "พอยต์" : "pts"}`,
    };
  }
  return {
    won: false,
    text: th ? `ไม่ได้ ${label}` : `${label} — no prize`,
    sub: `-${fmt(stake)} ${th ? "พอยต์" : "pts"}`,
  };
}

/** Small caps label used inside board HUDs. */
export function HudLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <span className={cn("text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40", className)}>{children}</span>;
}

/** A stage pill: label above, value below, optional accent. */
export function StageStat({
  label,
  value,
  accent,
  className,
}: {
  label: string;
  value: React.ReactNode;
  accent?: string;
  className?: string;
}) {
  return (
    <div className={cn("rounded-xl border border-white/10 bg-black/45 px-3 py-1.5 text-center backdrop-blur-sm", className)}>
      <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-white/40">{label}</div>
      <div className="font-mono text-sm font-black tabular-nums" style={{ color: accent ?? "#ffffff" }}>
        {value}
      </div>
    </div>
  );
}
