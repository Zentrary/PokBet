"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import type { DemoSlot } from "@/lib/demo-slots";
import "./demo-slots.css";

const SLOW_LOAD_MS = 12000;

/**
 * In-site player for one third-party demo slot.
 *
 * The provider launch url is embedded in an iframe that fills the viewport — the visitor never
 * leaves the site. A same-origin overlay covers the frame until the provider document reports
 * load; if the provider takes too long (or refuses embedding) the overlay offers the provider url
 * in a new tab as an explicit, user-initiated fallback.
 */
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
    <div className="dsl-frame" role="dialog" aria-label={game.name}>
      <div className="dsl-frame-bar">
        <Link href="/games/demo-slots" className="dsl-back">
          ‹ {th ? "คลังเดโม" : "Demo lobby"}
        </Link>
        <strong>{game.name}</strong>
        <span className="dsl-badge">{game.provider}</span>
        <a
          className="dsl-external"
          href={game.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          {th ? "เปิดหน้าต่างใหม่" : "Open in new tab"}
        </a>
      </div>
      <div className={loaded ? "dsl-loading gone" : "dsl-loading"} aria-live="polite">
        <span className="dsl-spinner" aria-hidden="true" />
        {slow ? (
          <>
            <span>
              {th
                ? "เกมโหลดนานกว่าปกติ ผู้ให้บริการอาจไม่อนุญาตให้ฝังเกมในหน้าเว็บ"
                : "This game is taking unusually long — the provider may not allow in-page embedding."}
            </span>
            <a href={game.url} target="_blank" rel="noopener noreferrer">
              {th ? "เปิดเกมในแท็บใหม่" : "Open the game in a new tab"}
            </a>
          </>
        ) : (
          <span>
            {th
              ? "กำลังโหลดเกมจากผู้ให้บริการ…"
              : "Loading the game from the provider…"}
          </span>
        )}
      </div>
      <iframe
        src={game.url}
        title={game.name}
        allow="fullscreen; autoplay"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
      />
    </div>
  );
}
