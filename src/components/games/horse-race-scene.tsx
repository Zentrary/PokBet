"use client";

import Image from "next/image";
import { racePosition } from "@/lib/horse-race-scene";

const colors = ["#f26a60", "#5fc6d5", "#c19aff", "#f7c560", "#9acf80", "#ed8ab3"];

/** Presentation only; the settled server ranking remains the sole source of results. */
export function HorseRaceScene({ ranking, tick, reduced, th }: { ranking: number[]; tick: number; reduced: boolean; th: boolean }) {
  const progress = reduced ? 1 : Math.min(tick / 30, 1);
  return <div data-ready="true" role="img" aria-label={th ? "ภาพการแข่งขันม้าจำลอง" : "Simulated horse race"} className="relative mt-6 overflow-hidden rounded-2xl border border-gold/30 bg-[#21382c] shadow-[inset_0_0_30px_#0008]">
    <Image src="/games/horse-race-track.jpg" alt="" fill sizes="(min-width: 1024px) 700px, 100vw" className="object-cover" />
    <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-black/20 via-[#132d21]/35 to-[#1b140e]/65" />
    <div aria-hidden className="relative px-2 pb-2 pt-12 sm:px-4 sm:pt-14">
      <div className="absolute inset-x-3 top-2 flex items-center justify-between rounded-lg border border-white/15 bg-black/65 px-3 py-1.5 text-[10px] font-black tracking-widest text-amber-100 sm:text-xs"><span>{th ? "สนามแข่งจำลอง" : "SIMULATED RACE"}</span><span>{progress >= 1 ? (th ? "เข้าเส้นชัย" : "FINISH") : (th ? "กำลังแข่งขัน" : "RACING")}</span></div>
      <div className="absolute bottom-2 right-[12%] top-12 w-1 bg-[repeating-linear-gradient(to_bottom,#fff_0_7px,#25221c_7px_14px)] opacity-75 sm:top-14" />
      {Array.from({length:6}, (_, i) => {
        const rank = ranking.indexOf(i + 1);
        const x = Math.max(0, Math.min(1, racePosition(progress, i, rank) / 57));
        return <div key={i} className="relative h-10 border-b border-white/20 sm:h-14">
          <span className="absolute left-0 top-2 z-10 grid h-5 w-5 place-items-center rounded-full text-[10px] font-black text-[#15100b] sm:h-6 sm:w-6" style={{background:colors[i]}}>{i+1}</span>
          <div className="absolute top-0 h-full w-16 will-change-transform sm:w-24" style={{left:`calc(3% + ${x * 73}%)`, transition: reduced ? "none" : "left 240ms linear"}}>
            <Image src="/games/horse-racer.png" alt="" fill sizes="96px" className={`object-contain drop-shadow-[0_3px_3px_#000b] ${!reduced && progress < 1 ? "horse-race-bob" : ""}`} style={{filter:`hue-rotate(${i*32}deg)`}} />
          </div>
        </div>;
      })}
    </div>
  </div>;
}
