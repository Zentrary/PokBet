"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, BookOpen, Lightbulb, ListChecks, TriangleAlert } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { gameGuide, type GuideEntry } from "@/lib/game-guide";
import { useCasinoConfig } from "@/lib/use-casino-config";
import { usePageTitle } from "@/components/page-title";

function PokDengPayouts({ th }: { th: boolean }) {
  const { config: c, loading, usingDefaults } = useCasinoConfig();
  return <section className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-5 text-sm text-white/75">
    <h2 className="font-bold text-white">{th ? "อัตราจ่ายปัจจุบัน" : "Current payouts"}</h2>
    {loading ? <p className="mt-2">{th ? "กำลังโหลด" : "Loading"}…</p> : usingDefaults ? <p className="mt-2 text-amber-200">{th ? "ไม่สามารถโหลดอัตราปัจจุบัน กรุณาลองใหม่ก่อนเล่น" : "Current rates unavailable; retry before playing."}</p> : <>
      <p className="mt-2">{th ? "กำไรเมื่อชนะปกติ" : "Normal win profit"}: {(c.pokdeng_win_profit_percent / 100).toFixed(2)} : 1</p>
      <p>{th ? "ป็อก · คู่ · เด้ง" : "Pok · pair · deng"}: ×{c.pokdeng_pok_multiplier} / ×{c.pokdeng_pair_multiplier} / ×{c.pokdeng_deng_multiplier}</p>
      <p>{th ? "สเตรท · ฟลัช · ไพ่รูป 3 ใบ" : "Straight · flush · three pictures"}: ×{c.pokdeng_straight_multiplier} / ×{c.pokdeng_flush_multiplier} / ×{c.pokdeng_pictures_multiplier}</p>
      <p>{th ? "สเตรทฟลัช · ตอง" : "Straight flush · three of a kind"}: ×{c.pokdeng_straight_flush_multiplier} / ×{c.pokdeng_trips_multiplier}</p>
      <p className="mt-2 text-xs text-white/50">{th ? "ตัวคูณใช้กับกำไรเมื่อชนะ ปัดลงเป็นพอยต์เต็ม (กำไรขั้นต่ำ 1 พอยต์เมื่ออัตราและตัวคูณมากกว่า 0) คืนทุนเมื่อชนะหรือเสมอ การตั้งค่าอาจเปลี่ยนได้" : "Multipliers apply to win profit, rounded down to whole points, with at least 1 point when both rate and multiplier are positive. Stake is returned on a win or tie. Settings may change."}</p>
    </>}
  </section>;
}

export function GuideDetailView({ entry }: { entry: GuideEntry }) {
  const { t, lang } = useI18n();
  const th = lang === "th";
  usePageTitle(th ? `คู่มือเกม: ${entry.title}` : `Game guide: ${entry.title}`);

  const cover = entry.cover;
  const chapterEntries = gameGuide.filter((item) => item.chapter === entry.chapter && item.id !== entry.id).slice(0, 3);
  const newsletterFocus = th ? "อ่านขั้นตอนนี้ทีละขั้น แล้วค่อยเปิดเกม" : "Follow the steps first, then open the game";

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
      {/* back / status row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/account/game-guide"
          className="inline-flex items-center gap-1.5 text-sm text-white/55 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" /> {t("guide.back_to_guide")}
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[12px] font-bold uppercase tracking-widest text-gold">
          <BookOpen className="h-3.5 w-3.5" /> {t("guide.eyebrow")}
        </span>
      </div>

      {/* hero */}
      <header className="relative mt-4 overflow-hidden rounded-2xl border border-white/10 bg-[#0d0f14]">
        <div className="relative aspect-[16/8] sm:aspect-[16/6]">
          <Image
            src={cover.image}
            alt=""
            fill
            sizes="(min-width: 1024px) 1024px, 100vw"
            className="object-cover"
            style={{ objectPosition: cover.focus }}
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0f14] via-[#0d0f14]/35 to-transparent" />
          <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.28em] text-gold/90">
              {t(`guide.chapter.${entry.chapter}`)}
            </div>
            <h1 className="mt-1.5 font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">
              {entry.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/75 sm:text-base sm:leading-7">
              {entry.summary[th ? 0 : 1]}
            </p>
          </div>
        </div>
      </header>

      {/* CTA */}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link
          href={entry.href}
          className="inline-flex h-12 items-center gap-2 rounded-[10px] border border-gold/50 bg-gradient-to-b from-gold/30 to-gold/10 px-6 text-sm font-bold text-gold shadow-[0_10px_30px_-12px_rgba(224,168,46,0.55)] transition hover:from-gold/40 hover:to-gold/20"
        >
          {t("guide.open_game")}: {entry.title}
          <ArrowRight className="h-4 w-4" />
        </Link>
        <span className="text-xs text-white/40">{newsletterFocus}</span>
      </div>

      {/* steps */}
      <section className="mt-8 rounded-2xl border border-white/10 bg-[#101218] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <ListChecks className="h-5 w-5 text-gold/80" />
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.steps_title")}</h2>
        </div>
        <ol className="mt-4 space-y-3 sm:grid sm:grid-cols-2 sm:gap-3 sm:space-y-0">
          {entry.steps.map(([thText, enText], i) => (
            <li key={i} className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-black/25 p-3.5">
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-gold/15 text-[13px] font-bold text-gold">
                {i + 1}
              </span>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/35">
                  {t("guide.step_label")} {i + 1}
                </div>
                <p className="mt-1 text-sm leading-6 text-white/80">{th ? thText : enText}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* note callout */}
      <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] p-4">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <p className="text-sm leading-6 text-amber-100/85">{entry.note[th ? 0 : 1]}</p>
      </div>

      {/* details */}
      <section className="mt-8">
        <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.details_title")}</h2>
        <div className="mt-3 space-y-3">
          {entry.details.map(([thText, enText], i) => (
            <p key={i} className="text-sm leading-7 text-white/65 sm:text-[15px] sm:leading-8">
              {th ? thText : enText}
            </p>
          ))}
        </div>
      </section>


      {entry.id === "pokdeng" && <PokDengPayouts th={th} />}
      {/* tips */}
      <section className="mt-8 rounded-2xl border border-white/10 bg-[#101218] p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-gold/80" />
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.tips_title")}</h2>
        </div>
        <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {entry.tips.map(([thText, enText], i) => (
            <li
              key={i}
              className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-black/25 p-3.5 text-sm leading-6 text-white/75"
            >
              <Lightbulb className="mt-1 h-3.5 w-3.5 shrink-0 text-gold/70" />
              {th ? thText : enText}
            </li>
          ))}
        </ul>
      </section>

      {/* related */}
      {chapterEntries.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-lg font-bold text-white sm:text-xl">{t("guide.related_title")}</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {chapterEntries.map((item) => (
              <Link
                key={item.id}
                href={`/account/game-guide/${item.id}`}
                className="group flex items-center gap-3 rounded-xl border border-white/10 bg-[#101218] p-3 transition-colors hover:border-white/25"
              >
                <div className="relative h-14 w-20 shrink-0 overflow-hidden rounded-lg bg-[#090b10]">
                  <Image
                    src={item.cover.image}
                    alt=""
                    fill
                    sizes="80px"
                    className="object-cover"
                    style={{ objectPosition: item.cover.focus }}
                  />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">{item.title}</div>
                  <div className="mt-1 inline-flex items-center gap-1 text-[12px] font-semibold text-gold/80">
                    {t("guide.read_guide")}
                    <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
