"use client";

/**
 * The shared frame every slot cabinet sits in.
 *
 * The four slots were built at different times and drifted apart: Aztec Gold renders inside the
 * site shell, Solara is an in-flow panel, and Candy Wonderland took over the whole viewport with
 * `fixed inset-0` — so leaving the lobby and opening a slot felt like leaving the website. This
 * component is the missing constant: one back control, one title block, one locale switch, one
 * wallet chip, in the same place on all four, drawn in the same language as the rest of the site.
 *
 * It deliberately owns *chrome only*. Each cabinet keeps its own art, colours and reels; what
 * becomes consistent is where the furniture lives and how it talks.
 */

import Link from "next/link";
import { ArrowLeft, Maximize2, Minimize2, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";

export interface SlotShellProps {
  /** Localised game name, e.g. วิหารสุริยัน / Solara. */
  title: string;
  /** One short line under the title — the game's own flavour, already localised. */
  tagline?: string;
  /** Extra chips (RTP, ways-to-win, DEMO badge) shown next to the title. */
  badges?: ReactNode;
  /** Points balance when playing with the site wallet; omit for a demo-only cabinet. */
  balance?: number | null;
  /** True while the site wallet is in use, false for demo credits. */
  real?: boolean;
  /** Fullscreen affordance; omitted where the cabinet manages its own viewport. */
  onToggleFullscreen?: () => void;
  fullscreen?: boolean;
  /** Optional right-aligned controls (sound, info, settings). */
  actions?: ReactNode;
  /** The cabinet itself. */
  children: ReactNode;
  className?: string;
}

function formatPoints(value: number): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

/**
 * The language switch. Every other page gets this from the site header; a cabinet that covers the
 * header (or replaces it) has to bring its own, which is why the Thai text used to vanish the
 * moment a game took over the screen.
 */
export function SlotLocaleSwitch({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useI18n();
  return (
    <div
      role="group"
      aria-label={lang === "th" ? "เลือกภาษา" : "Choose language"}
      className={`inline-flex shrink-0 items-center rounded-lg border border-white/20 bg-black/25 p-0.5 ${
        compact ? "text-[10px]" : "text-[11px]"
      }`}
    >
      {(["th", "en"] as const).map((code) => {
        const active = lang === code;
        return (
          <button
            key={code}
            type="button"
            onClick={() => setLang(code)}
            aria-pressed={active}
            className={`rounded-[6px] px-2 py-1 font-bold uppercase tracking-wide transition ${
              active ? "bg-white text-black" : "text-white/70 hover:text-white"
            }`}
          >
            {code}
          </button>
        );
      })}
    </div>
  );
}

export function SlotShell({
  title,
  tagline,
  badges,
  balance,
  real = false,
  onToggleFullscreen,
  fullscreen = false,
  actions,
  children,
  className = "",
}: SlotShellProps) {
  const { lang } = useI18n();
  const th = lang === "th";

  return (
    <div className={`flex min-h-[calc(100svh-64px)] w-full flex-col bg-[#0b0a09] ${className}`}>
      {/* ---------------------------------------------------------------- cabinet chrome */}
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-white/10 bg-[#14110d]/95 px-3 py-2 backdrop-blur-md sm:px-5">
        <Link
          href="/games"
          aria-label={th ? "กลับหน้าเกม" : "Back to games"}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 transition hover:bg-white/[0.14] hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>

        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-[15px] font-extrabold leading-tight text-[#f4ecda] sm:text-base">
            {title}
          </h1>
          {tagline && (
            <p className="truncate text-[11px] leading-tight text-white/45">{tagline}</p>
          )}
        </div>

        {badges && <div className="hidden shrink-0 items-center gap-1.5 sm:flex">{badges}</div>}

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {balance !== undefined && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e8c877]/40 bg-[#e8c877]/[0.12] px-2.5 py-1 text-[12px] font-bold text-[#f0d79a]"
              title={th ? "ยอดคะแนนที่ใช้ได้" : "Available points"}
            >
              <Wallet className="h-3.5 w-3.5" />
              {real && balance !== null ? formatPoints(balance) : th ? "เดโม" : "DEMO"}
            </span>
          )}
          {actions}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-pressed={fullscreen}
              aria-label={
                fullscreen
                  ? th
                    ? "ออกจากเต็มหน้าจอ"
                    : "Exit fullscreen"
                  : th
                    ? "เต็มหน้าจอ"
                    : "Fullscreen"
              }
              className="grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-white/[0.06] text-white/75 transition hover:bg-white/[0.14] hover:text-white"
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}
          <SlotLocaleSwitch />
        </div>
      </header>

      {/* ---------------------------------------------------------------- the cabinet */}
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  );
}
