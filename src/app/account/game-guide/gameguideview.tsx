"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BookOpen, ListChecks, Lightbulb, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { gameGuide, type GuideEntry } from "@/lib/game-guide";

const chapters: { id: GuideEntry["chapter"]; th: string; en: string }[] = [
  { id: "cards", th: "เกมการ์ด", en: "Card games" },
  { id: "points", th: "เกมเดิมพันพอยต์", en: "Point games" },
  { id: "collection", th: "กล่องสุ่ม", en: "Loot boxes" },
  { id: "lottery", th: "หวย", en: "Lottery" },
];

export function GameGuideView() {
  const { t, lang } = useI18n();
  const th = lang === "th";

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/games" className="mb-6 inline-flex text-sm text-white/55 transition-colors hover:text-white">
        {t("guide.all_games")}
      </Link>

      {/* ===== hero ===== */}
      <header className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#101218] p-6 sm:p-8">
        <div aria-hidden className="pointer-events-none absolute inset-0">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-gold/[0.09] blur-3xl" />
          <div className="absolute -bottom-28 left-10 h-64 w-64 rounded-full bg-cyan-500/[0.07] blur-3xl" />
        </div>
        <div className="relative">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.28em] text-gold/85">
            <BookOpen className="h-3.5 w-3.5" /> {t("guide.eyebrow")}
          </div>
          <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
            {t("guide.title")}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60 sm:text-base sm:leading-7">
            {t("guide.subtitle")}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold">
              <Sparkles className="h-3.5 w-3.5" />
              {gameGuide.length} {t("guide.games_count")}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/70">
              <ListChecks className="h-3.5 w-3.5" />
              {th ? "ขั้นตอนทีละขั้น" : "Step by step"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/70">
              <Lightbulb className="h-3.5 w-3.5" />
              {th ? "สำหรับผู้เริ่มต้น" : "For beginners"}
            </span>
          </div>
        </div>
      </header>

      {/* ===== chapters ===== */}
      <div className="mt-10 space-y-12">
        {chapters.map((chapter) => {
          const entries = gameGuide.filter((entry) => entry.chapter === chapter.id);
          if (entries.length === 0) return null;
          return (
            <section key={chapter.id} id={chapter.id} className="scroll-mt-24">
              <div className="mb-4 flex items-baseline justify-between gap-4 border-b border-white/10 pb-3">
                <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
                  {t(`guide.chapter.${chapter.id}`)}
                </h2>
                <span className="text-sm tabular-nums text-white/45">
                  {entries.length} {t("guide.chapter.game_plural")}
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {entries.map((entry) => {
                  const cover = entry.cover;
                  return (
                    <article
                      key={entry.id}
                      className="group flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-[#101218] transition-colors hover:border-white/20"
                    >
                      <Link href={`/account/game-guide/${entry.id}`} className="block" aria-label={entry.title}>
                        <div className="relative aspect-[16/10] overflow-hidden bg-[#090b10] sm:aspect-[16/10]">
                          <Image
                            src={cover.image}
                            alt=""
                            fill
                            sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw"
                            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                            style={{ objectPosition: cover.focus }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                          <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 sm:inset-x-5 sm:bottom-4">
                            <h3 className="font-display text-xl font-semibold leading-tight text-white sm:text-2xl">
                              {entry.title}
                            </h3>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/15 bg-black/50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white/80 backdrop-blur-sm">
                              {t("guide.read_guide")}
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          </div>
                        </div>
                      </Link>

                      <div className="flex h-full flex-1 flex-col p-4 sm:p-5">
                        <p className="text-sm leading-6 text-white/65">{entry.summary[th ? 0 : 1]}</p>
                        <ol className="mt-3 space-y-1.5">
                          {entry.steps.slice(0, 3).map(([thText, enText], i) => (
                            <li key={i} className="flex items-start gap-2 text-[13px] leading-5 text-white/50">
                              <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold/15 text-[10px] font-bold text-gold">
                                {i + 1}
                              </span>
                              <span>{th ? thText : enText}</span>
                            </li>
                          ))}
                        </ol>
                        <div className="mt-4 flex flex-wrap gap-2 border-t border-white/10 pt-3">
                          <Link
                            href={`/account/game-guide/${entry.id}`}
                            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gold/40 bg-gold/10 px-3 text-sm font-semibold text-gold transition-colors duration-150 hover:bg-gold/20"
                          >
                            {t("guide.read_guide")}
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                          <Link
                            href={entry.href}
                            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 text-sm font-medium text-white transition-colors duration-150 hover:border-white/30 hover:bg-white/[0.06]"
                          >
                            {t("guide.open_game")}
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
