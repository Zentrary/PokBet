"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, ExternalLink, RotateCw } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { DemoSlot } from "@/lib/demo-slots";
import "./demo-slots.css";

const SLOW_LOAD_MS = 12000;

/** In-site player for provider demos. Loading a provider URL in the frame does not guarantee the provider will authorize this site's origin. */
export function DemoSlotPlayer({ game }: { game: DemoSlot }) {
  const { lang } = useI18n();
  const th = lang === "th";
  const isPgSoft = game.provider === "PG Soft";
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [slow, setSlow] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // The cross-origin player cannot be inspected, so a load event is not proof the game is playable.
  useEffect(() => {
    if (frameLoaded) return;
    const timer = window.setTimeout(() => setSlow(true), SLOW_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [attempt, frameLoaded]);

  const retry = () => {
    setFrameLoaded(false);
    setSlow(false);
    setAttempt((value) => value + 1);
  };

  const status = frameLoaded
    ? isPgSoft
      ? th
        ? "หน้าเดโมตอบกลับแล้ว หากยังเห็นข้อความ This content is blocked ผู้ให้บริการต้องอนุญาตโดเมนเว็บนี้ก่อน"
        : "The demo page responded. If it says “This content is blocked,” the provider must authorize this site's domain."
      : th
        ? "หน้าเกมตอบกลับแล้ว แต่เว็บไซต์ตรวจสอบการเริ่มเล่นใน iframe ไม่ได้ หากจอดำให้ลองโหลดใหม่"
        : "The game page responded, but this site cannot verify gameplay inside the iframe. Retry if it stays blank."
    : slow
      ? isPgSoft
        ? th
          ? "PG Soft ยังไม่ส่งหน้าเกมมา หากโดเมนนี้ยังไม่ได้รับอนุญาต การตั้งค่าในเว็บเราจะปลดบล็อกแทนผู้ให้บริการไม่ได้"
          : "PG Soft has not returned the game page. If this domain is not authorized, our site cannot override the provider's block."
        : th
          ? "ยังไม่ได้รับการตอบกลับจากผู้ให้บริการ ลองใหม่หรือเปิดเกมในแท็บใหม่"
          : "The provider has not responded. Retry or open its demo in a new tab."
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
          aria-label={th ? `เปิดเดโม ${game.name} กับผู้ให้บริการในแท็บใหม่` : `Open ${game.name} with the provider in a new tab`}
        >
          <ExternalLink aria-hidden="true" />
          <span>{th ? "เปิดแท็บใหม่" : "New tab"}</span>
        </a>
      </div>

      {isPgSoft && (frameLoaded || slow) && (
        <p className="dsl-pg-provider-note" role="note">
          {th
            ? "หากกรอบเกมแสดง “This content is blocked” แปลว่า PG Soft/ผู้ให้บริการยังไม่อนุญาตโดเมนของเว็บนี้ ต้องให้ผู้ให้บริการเพิ่มโดเมนจริงของเว็บลง allowlist หรือออก official launch URL สำหรับเว็บนี้ การเพิ่มสิทธิ์ในเบราว์เซอร์หรือแก้ CSP ฝั่งเราไม่สามารถปลดบล็อกนโยบายของ PG Soft ได้"
            : "If the frame shows “This content is blocked,” PG Soft/the operator has not authorized this site's domain. Ask them to allowlist your live site origin or issue an official launch URL for this site. Browser or CSP changes on our side cannot override a provider-side restriction."}
        </p>
      )}

      {!frameLoaded && (
        <div className={slow ? "dsl-loading is-slow" : "dsl-loading"} aria-hidden="true">
          {slow ? <AlertTriangle className="dsl-load-warning-icon" /> : <span className="dsl-spinner" />}
          <span className="dsl-loading-message">
            {slow
              ? th
                ? "เกมยังไม่ยืนยันว่าเล่นได้ ตรวจสถานะผู้ให้บริการแล้วลองใหม่"
                : "The game has not been confirmed playable. Check provider availability and retry."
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
    </div>
  );
}
