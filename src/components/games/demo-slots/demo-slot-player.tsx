"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ExternalLink, RotateCw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DemoSlot } from "@/lib/demo-slots";
import "./demo-slots.css";

const SLOW_LOAD_MS = 12000;

/**
 * In-site player for partner demos. PG Soft demos start with a deliberate top-level launch because
 * their demo host may refuse third-party iframe embedding; users can still try the iframe manually.
 */
export function DemoSlotPlayer({ game }: { game: DemoSlot }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const isPgSoft = game.provider === "PG Soft";
  const [showEmbeddedPlayer, setShowEmbeddedPlayer] = useState(!isPgSoft);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // An iframe load event only confirms that its document navigated; it does not prove that the
  // cross-origin game's canvas rendered or became playable. Keep the direct fallback visible.
  useEffect(() => {
    if (!showEmbeddedPlayer || frameLoaded) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [attempt, frameLoaded, showEmbeddedPlayer]);

  const retry = () => {
    setFrameLoaded(false);
    setSlow(false);
    setAttempt((value) => value + 1);
  };

  const startEmbeddedPlayer = () => {
    setFrameLoaded(false);
    setSlow(false);
    setAttempt((value) => value + 1);
    setShowEmbeddedPlayer(true);
  };

  const status = frameLoaded
    ? th
      ? "หน้าเกมตอบกลับแล้ว แต่เว็บไซต์ตรวจสอบการเริ่มเล่นใน iframe ไม่ได้ หากจอดำให้เปิดตรงกับผู้ให้บริการ"
      : "The game page responded, but this site cannot verify play inside the iframe. If it stays black, open it directly."
    : slow
      ? th
        ? "ยังไม่ได้รับการตอบกลับจากผู้ให้บริการ ลองใหม่หรือเปิดเกมโดยตรง"
        : "The provider has not responded yet. Retry or open the game directly."
      : th
        ? "กำลังเชื่อมต่อเกมจากผู้ให้บริการ…"
        : "Connecting to the game provider…";

  return (
    <div className="dsl-frame" role="region" aria-label={th ? `เกมเดโม ${game.name}` : `Demo player: ${game.name}`}>
      <header className="dsl-frame-bar">
        <Link href="/games/demo-slots" className="dsl-back">
          <ArrowLeft aria-hidden="true" />
          <span>{th ? "คลังเดโม" : "Demo lobby"}</span>
        </Link>
        <strong>{game.name}</strong>
        <span className="dsl-frame-provider">{game.provider}</span>
      </header>

      {!showEmbeddedPlayer ? (
        <section className="dsl-pg-launch" aria-labelledby="dsl-pg-launch-title">
          <div className="dsl-pg-launch-card">
            <span className="dsl-pg-launch-eyebrow">PG SOFT · DEMO</span>
            <h1 id="dsl-pg-launch-title">{th ? `ทดลองเล่น ${game.name}` : `Play ${game.name}`}</h1>
            <p className="dsl-pg-launch-copy">
              {th
                ? "โฮสต์เดโมของ PG Soft อาจจำกัดการฝังเกมใน iframe จากเว็บไซต์อื่น เราจึงเปิดเกมตรงกับหน้าเดโมเป็นค่าเริ่มต้น เพื่อหลีกเลี่ยงจอว่าง เกมนี้ใช้เครดิตเดโมของผู้ให้บริการ ไม่ใช้พอยต์ในกระเป๋าเว็บ"
                : "The PG Soft demo host may restrict embedding in third-party iframes. Open the demo directly to avoid a blank frame. This uses provider demo credits, not points from your site wallet."}
            </p>
            <div className="dsl-pg-launch-actions">
              <a
                className="dsl-pg-launch-link"
                href={game.url}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="strict-origin"
                aria-label={th ? `เปิดเดโม ${game.name} ในแท็บใหม่` : `Open ${game.name} demo in a new tab`}
              >
                <ExternalLink aria-hidden="true" />
                <span>{th ? "เปิดเกมเดโมในแท็บใหม่" : "Open demo in a new tab"}</span>
              </a>
              <button type="button" className="dsl-pg-embed-button" onClick={startEmbeddedPlayer}>
                {th ? "ลองเปิดในหน้านี้" : "Try embedded game"}
              </button>
            </div>
            <p className="dsl-pg-launch-note" role="note">
              {th
                ? "ถ้าเกมไม่เริ่มในแท็บใหม่ ให้ตรวจว่าโฮสต์เดโมยังเปิดให้บริการอยู่ หรือกลับมาลองเปิดในหน้านี้"
                : "If the new tab does not start, check whether the demo host is available, or try the embedded player here."}
            </p>
          </div>
        </section>
      ) : (
        <>
          <div className={slow || frameLoaded ? "dsl-frame-actions is-warning" : "dsl-frame-actions"}>
            <p className="dsl-frame-status" role="status" aria-live="polite">
              <span className="dsl-status-dot" aria-hidden="true" />
              <span className="dsl-frame-status-text">{status}</span>
            </p>
            <button
              type="button"
              className="dsl-retry"
              onClick={retry}
              aria-label={th ? "ลองโหลดเกมอีกครั้ง" : "Retry loading the game"}
            >
              <RotateCw aria-hidden="true" />
              <span>{th ? "ลองใหม่" : "Retry"}</span>
            </button>
            <a
              className="dsl-direct-link"
              href={game.url}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="strict-origin"
              aria-label={th ? `เปิด ${game.name} โดยตรงกับผู้ให้บริการในแท็บใหม่` : `Open ${game.name} directly with the provider in a new tab`}
            >
              <ExternalLink aria-hidden="true" />
              <span>{th ? "เปิดตรง" : "Open directly"}</span>
            </a>
          </div>

          {!frameLoaded && (
            <div className={slow ? "dsl-loading is-slow" : "dsl-loading"} aria-hidden="true">
              {slow ? <AlertTriangle className="dsl-load-warning-icon" /> : <span className="dsl-spinner" />}
              <span className="dsl-loading-message">
                {slow
                  ? th
                    ? "ยังไม่ยืนยันว่าเกมแสดงผลได้ ลองเปิดตรงกับผู้ให้บริการ"
                    : "The game has not been confirmed playable. Try opening it directly with the provider."
                  : th
                    ? "กำลังโหลดหน้าเกมจากผู้ให้บริการ…"
                    : "Loading the game page from the provider…"}
              </span>
            </div>
          )}

          <iframe
            key={attempt}
            src={game.url}
            title={game.name}
            allow="autoplay; fullscreen; gamepad; accelerometer; gyroscope"
            allowFullScreen
            referrerPolicy="strict-origin"
            onLoad={() => {
              setFrameLoaded(true);
              setSlow(false);
            }}
          />
        </>
      )}
    </div>
  );
}
