"use client";

import { cn } from "@/lib/utils";

type Props = {
  digits: string[];
  reference: string;
  /** optional label for the crimson band chip — draw time or round label */
  timeLabel?: string;
  roundLabel?: string;
  dateLabel?: string;
  price?: number;
  payout?: number | null;
  prizeLabel?: string | null;
  status?: "active" | "settled" | "drawn";
  /** show the paddle state on the slip: waiting for the draw */
  small?: boolean;
  /** Thai vs English labels on the slip itself */
  th?: boolean;
};

/**
 * The Thai หวย slip: cream paper, crimson header band, perforated edges,
 * six digit cells in monospace — the classic look, tinted for the site's gold.
 */
export function LotterySlip({
  digits,
  reference,
  timeLabel,
  roundLabel,
  dateLabel,
  price,
  payout,
  prizeLabel,
  status = "active",
  small = false,
  th = true,
}: Props) {
  const showResult = status === "settled" && (payout ?? 0) > 0;
  const chip = timeLabel || roundLabel || "";
  const labels = th
    ? { header: "หวยเว็บ", won: "ถูกรางวัล", noMatch: "ไม่ได้รางวัล", pending: "รอผล" }
    : { header: "Lottery", won: "Won", noMatch: "No match", pending: "Pending" };
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-lg border border-[#d8b56a]/50 shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)]",
        small ? "text-[12px]" : "text-sm",
      )}
      style={{ background: "linear-gradient(180deg,#faf1dc 0%,#f3e2bd 100%)" }}
    >
      {/* perforation strip */}
      <div aria-hidden className="flex justify-around py-1 border-b border-dashed border-[#8e1e18]/40">
        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-[#8e1e18]/50" />
        ))}
      </div>

      {/* crimson band */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5" style={{ background: "#8e1e18" }}>
        <span className="font-display font-extrabold tracking-wide text-[#f6e8c8]">
          {labels.header}
        </span>
        {chip && (
          <span className="rounded-full bg-[#f6e8c8]/15 px-2 py-0.5 font-mono text-[11px] uppercase tracking-widest text-[#f6e8c8]">
            {chip}
          </span>
        )}
      </div>

      <div className={cn("text-center", small ? "px-2.5 py-2" : "px-4 py-3")}>
        {dateLabel && (
          <div className="font-mono text-[11px] uppercase tracking-[0.18em] text-[#7a4a20]/70">{dateLabel}</div>
        )}
        {/* the six digits */}
        <div className={cn("my-1.5 flex justify-center", small ? "gap-1" : "gap-1.5")}>
          {digits.map((d, i) => (
            <span
              key={i}
              className={cn(
                "flex items-center justify-center border-2 border-[#8e1e18] bg-white font-mono font-black leading-none text-[#2a1210] shadow-[inset_0_-3px_0_#f3e2bd]",
                small ? "h-8 w-6 text-lg" : "h-12 w-9 text-2xl",
              )}
              style={{ borderRadius: 6 }}
            >
              {d}
            </span>
          ))}
        </div>
        {/* nother row: id + price + status */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-[#7a4a20]">
          <span title={reference} className="min-w-0 truncate font-mono uppercase tracking-wider">{reference}</span>
          <span className="flex shrink-0 items-center gap-2">
            {price !== undefined && <span>{price.toLocaleString("en-US")} pts</span>}
            {status === "settled" && payout !== undefined && payout !== null && payout > 0 && (
              <span className="rounded bg-[#1d7a46] px-1.5 py-0.5 font-bold text-white">{labels.won}</span>
            )}
            {status === "settled" && (payout ?? 0) === 0 && (
              <span className="rounded bg-[#857464]/30 px-1.5 py-0.5 font-semibold text-[#6b5636]">{labels.noMatch}</span>
            )}
            {status === "active" && (
              <span className="rounded bg-[#b8860b]/20 px-1.5 py-0.5 font-semibold text-[#6d5a1d]">{labels.pending}</span>
            )}
          </span>
        </div>
      </div>

      {/* bottom gold rule */}
      <div aria-hidden className="h-1.5 w-full" style={{ background: "linear-gradient(90deg,#c89b2b,#f2d38a,#c89b2b)" }} />
      <div aria-hidden className="flex justify-around border-t border-dashed border-[#8e1e18]/40 pt-1 pb-1">
        {Array.from({ length: 12 }).map((_, i) => (
          <span key={i} className="h-1 w-1 rounded-full bg-[#8e1e18]/40" />
        ))}
      </div>

      {/* prize stamp overlay (settled winners) */}
      {showResult && (
        <div className="pointer-events-none absolute right-3 top-9 rotate-[7deg]">
          <div className="rounded border-2 border-[#b91c1c]/80 px-2 py-0.5 text-[11px] font-black uppercase tracking-widest text-[#b91c1c]/90">
            {labels.won}: {prizeLabel ?? (th ? "รางวัล" : "Prize")}
          </div>
        </div>
      )}
    </div>
  );
}
