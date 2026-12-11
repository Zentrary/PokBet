"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DemoSlot } from "@/lib/demo-slots";
import "./demo-slots.css";

const SLOW_LOAD_MS = 12000;

/** In-site player for one partner demo. The provider URL is used only as the iframe source. */
export function DemoSlotPlayer({ game }: { game: DemoSlot }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (loaded) return;
    const timer = setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => clearTimeout(timer);
  }, [loaded]);

  return (
    <div className="dsl-frame" role="dialog" aria-modal="true" aria-label={game.name}>
      <header className="dsl-frame-bar">
        <Link href="/games/demo-slots" className="dsl-back">
          <ArrowLeft aria-hidden="true" />
          <span>{th ? "คลังเดโม" : "Demo lobby"}</span>
        </Link>
        <strong>{game.name}</strong>
        <span className="dsl-frame-provider">{game.provider}</span>
      </header>
      <div className={loaded ? "dsl-loading gone" : "dsl-loading"} aria-live="polite">
        <span className="dsl-spinner" aria-hidden="true" />
        <span className="dsl-loading-message">
          {slow
            ? th
              ? "เกมใช้เวลาโหลดนาน ผู้ให้บริการอาจยังไม่อนุญาตให้ฝังเกมในเว็บไซต์นี้ ลองเกมอื่นหรือติดต่อทีมงาน"
              : "This game is taking longer than usual. The provider may not allow embedding on this site; try another title or contact support."
            : th
              ? "กำลังโหลดเกมจากผู้ให้บริการ…"
              : "Loading the game from the provider…"}
        </span>
      </div>
      <iframe
        src={game.url}
        title={game.name}
        allow="fullscreen; autoplay"
        referrerPolicy="strict-origin"
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}
