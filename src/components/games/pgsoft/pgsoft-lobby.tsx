"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useSlotRealPlayGate } from "@/lib/use-slot-real-play";
import { PGSOFT_GAMES, type PgsoftMode } from "@/lib/pgsoft/types";
import "./pgsoft.css";

type PgsoftConfigRow = {
  revision: number;
  enabled: boolean;
  demo_enabled: boolean;
  mode: "sandbox" | "live";
  max_stake: number;
};
type FrameState = {
  url: string;
  gameId: string;
  mode: PgsoftMode;
  servedBy: string;
};

/**
 * Operator lobby for provider-hosted games. Live play uses the provider's
 * iframe; demo launches use a same-origin local-credit mock with no provider
 * session or wallet callbacks. This page manages launch gates and the points rail.
 * Nothing from the provider is copied or hosted here.
 */
export function PgsoftLobby() {
  const { lang } = useI18n();
  const th = lang === "th";
  const auth = useAuth();
  const realPlay = useSlotRealPlayGate();
  const [config, setConfig] = useState<PgsoftConfigRow | null>(null);
  const [mode, setMode] = useState<PgsoftMode>("demo");
  const [frame, setFrame] = useState<FrameState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const eligible =
    !!auth.profile &&
    auth.profile.status === "active" &&
    (auth.profile.age ?? 0) >= 18;

  useEffect(() => {
    void supabase
      .from("tcg_pgsoft_config")
      .select("revision,enabled,demo_enabled,mode,max_stake")
      .eq("id", true)
      .single()
      .then(({ data }) => {
        if (data) setConfig(data as PgsoftConfigRow);
      });
  }, []);

  const launch = useCallback(
    async (gameId: string) => {
      if (busy) return;
      setBusy(gameId);
      setStatus(
        th
          ? `กำลังเปิดเซสชัน ${gameId}…`
          : `Opening a ${gameId} session…`,
      );
      try {
        const session = (await supabase.auth.getSession()).data.session;
        if (!session) throw new Error("AUTH_REQUIRED");
        const response = await fetch("/api/games/pgsoft/launch", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ gameId, mode }),
          signal: AbortSignal.timeout(30000),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error ?? "RESULT_UNKNOWN_RETRY");
        setFrame({
          url: result.url,
          gameId: result.gameId,
          mode: result.mode,
          servedBy: result.servedBy,
        });
        setStatus(
          result.servedBy === "provider"
            ? th
              ? "เกมโหลดจากเซิร์ฟเวอร์ของผู้ให้บริการโดยตรง"
              : "Game is served directly by the provider"
            : th
              ? "โหมดทดลอง — ใช้เครดิตจำลองและไม่เรียก wallet จริง"
              : "Demo only — local credits; no site-wallet calls",
        );
      } catch (error) {
        const code = error instanceof Error ? error.message : "unknown";
        setStatus(
          code === "AUTH_REQUIRED"
            ? th
              ? "กรุณาเข้าสู่ระบบก่อนเปิดเกม"
              : "Sign in before launching a game"
            : code === "GAME_DISABLED"
              ? th
                ? "โหมดนี้ยังไม่เปิดให้บริการ — ทดลองได้หรือรอแอดมินเปิดระบบ"
                : "This mode is not open yet — use demo or wait for admin activation"
              : code === "PROVIDER_NOT_CONFIGURED"
                ? th
                  ? "โหมดเล่นจริงต้องตั้งค่า Live provider ให้ครบ — ตอนนี้ใช้โหมดทดลองได้"
                  : "Real play needs a configured live provider. Use demo mode for now."
                : th
                  ? `เปิดเกมไม่สำเร็จ (${code})`
                  : `Launch failed (${code})`,
        );
      } finally {
        setBusy(null);
      }
    },
    [busy, mode, th],
  );

  const closeFrame = useCallback(async () => {
    setFrame(null);
    try {
      await auth.refresh();
    } catch {
      // Balance refresh is cosmetic; the launcher stays usable.
    }
    setStatus(
      th
        ? `ปิดเกมแล้ว ยอดพอยต์ล่าสุด ${auth.balance.toLocaleString()}`
        : `Game closed · latest points ${auth.balance.toLocaleString()}`,
    );
  }, [auth, th]);

  const realBlocked =
    !realPlay.loading && !realPlay.allowed;

  return (
    <div className="pfs-shell">
      <header className="pfs-top">
        <Link href="/games" className="pfs-back">
          ‹ {th ? "เกมทั้งหมด" : "All games"}
        </Link>
        <div className="pfs-title">
          <span>{th ? "คลังเกมผู้ให้บริการ" : "Provider games"}</span>
          <small>
            {config?.mode === "live"
              ? th
                ? "โหมดจริง · เกมจากเซิร์ฟเวอร์ผู้ให้บริการ"
                : "Live · provider-served games"
              : th
                ? "โหมดทดลอง · เครดิตจำลอง ไม่แตะ wallet จริง"
                : "Demo · local credits, isolated from the site wallet"}
          </small>
        </div>
        <div className="pfs-balance">
          <small>{th ? "พอยต์" : "Points"}</small>
          <strong>{Math.round(auth.balance).toLocaleString()}</strong>
        </div>
      </header>

      <div className="pfs-mode" role="group" aria-label={th ? "โหมดเล่น" : "Play mode"}>
        <button
          type="button"
          className={mode === "demo" ? "on" : ""}
          onClick={() => setMode("demo")}
        >
          {th ? "ทดลอง (เครดิตฟรี)" : "Demo (free credits)"}
        </button>
        <button
          type="button"
          className={mode === "real" ? "on" : ""}
          disabled={!eligible || !config?.enabled || config.mode !== "live" || realBlocked}
          onClick={() => setMode("real")}
        >
          {th ? "กระเป๋าเว็บ (พอยต์จริง)" : "Site wallet (real points)"}
        </button>
      </div>
      <p className="pfs-note" role="status" aria-live="polite">
        {mode === "real"
          ? realBlocked
            ? th
              ? "ระบบกระเป๋าจริงของเกมผู้ให้บริการยังไม่เปิดในขณะนี้"
              : "Provider real play is closed right now."
            : !eligible
              ? th
                ? "บัญชีจริงต้องสถานะใช้งานและอายุ 18 ปีขึ้นไป"
                : "Real play needs an active account, age 18+."
              : !config?.enabled
                ? th
                  ? "ยังไม่เปิดบัญชีจริงสำหรับเกมผู้ให้บริการ — แอดมินเปิดผ่าน tcg_admin_pgsoft_config"
                  : "Provider real play is disabled — admin enables it via tcg_admin_pgsoft_config"
                : config.mode !== "live"
                  ? th
                    ? "ระบบ Live provider ยังไม่พร้อม — เปิดได้เฉพาะโหมดทดลอง"
                    : "Live provider is not configured — demo mode is available."
                  : th
                    ? "การเดิมพันจริงจะผ่าน wallet callback ที่ยืนยันตัวตนจากผู้ให้บริการ"
                    : "Real bets use provider-authenticated wallet callbacks."
          : th
            ? "โหมดทดลองไม่ใช้พอยต์จริง — เครดิตอยู่ในเกมและไม่มี wallet callback"
            : "Demo never touches real points — credits stay local and no wallet callback runs."}
      </p>

      <div className="pfs-games">
        {PGSOFT_GAMES.map((game) => (
          <article className="pfs-card" key={game.gameId}>
            <div className="pfs-art" aria-hidden="true">
              {game.title.slice(0, 1)}
            </div>
            <h2>{th ? game.titleTh : game.title}</h2>
            <p>
              {game.gameId} · RTP {game.rtpLabel}
            </p>
            <button
              type="button"
              onClick={() => void launch(game.gameId)}
              disabled={busy !== null || auth.loading}
            >
              {busy === game.gameId
                ? th
                  ? "กำลังเปิด…"
                  : "Opening…"
                : th
                  ? "เข้าเล่น"
                  : "Play"}
            </button>
          </article>
        ))}
      </div>
      <p className="pfs-note">
        {th
          ? "โหมดจริงโหลดเกมจากผู้ให้บริการโดยตรง ส่วนโหมดทดลองเป็นเกมจำลองของเว็บที่ใช้เครดิต local และไม่แตะ wallet พอยต์จริง"
          : "Live mode loads games from the provider. Demo uses this site's local-credit mock and never touches the real points wallet."}
      </p>
      {status && <p className="pfs-note pfs-status">{status}</p>}

      {frame && (
        <div className="pfs-frame" role="dialog" aria-label={frame.gameId}>
          <div className="pfs-frame-bar">
            <strong>{frame.gameId}</strong>
            <span className={`pfs-chip pfs-chip-${frame.servedBy}`}>
              {frame.servedBy === "provider"
                ? th
                  ? "จากผู้ให้บริการ"
                  : "Provider-served"
                : th
                  ? "Sandbox mock"
                  : "Sandbox mock"}
            </span>
            <a href={frame.url} target="_blank" rel="noopener noreferrer">
              {th ? "เปิดหน้าต่างใหม่" : "Open in new tab"}
            </a>
            <button type="button" onClick={() => void closeFrame()}>
              {th ? "ปิดเกม" : "Close"}
            </button>
          </div>
          <iframe
            src={frame.url}
            title={frame.gameId}
            allow="fullscreen; autoplay"
            referrerPolicy="no-referrer"
          />
        </div>
      )}
    </div>
  );
}
