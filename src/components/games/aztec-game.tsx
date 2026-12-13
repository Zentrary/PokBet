"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArcadeHistory, ArcadeLayout, BalanceLine, MobilePlayBar, useArcadeWallet } from "@/components/arcade-ui";
import { originalsError, useIdem } from "@/components/games/originals-kit";
import { useAuth, useToast } from "@/components/providers";
import { Card } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { sfx } from "@/lib/sound";
import { supabase } from "@/lib/supabase";
import { useRoundHistory } from "@/lib/use-game-config";
import { cn, fmt } from "@/lib/utils";
import "./aztec/aztec-slot.css";

/**
 * Treasures of Aztec — the site's own 5×3 slot.
 *
 * The board is a mirror, not an authority: `tcg_aztec_spin` draws the grid, evaluates the ten
 * paylines, spends the stake and pays the win in one transaction, and the art you see is the grid
 * it returned. Free spins are server state (`tcg_aztec_state`), so closing the tab does not spend
 * them and refreshing does not create them. The reel weights never leave the database — only the
 * paytable does — so nobody can read the odds out of the bundle.
 *
 * Assets: every symbol, frame and background under `public/games/aztec/` is cut from the operator's
 * own art pack (the atlases were split into one editable file per symbol).
 */

type PayRow = { code: string; pay3: number; pay4: number; pay5: number };

type Info = {
  enabled: boolean;
  rtp: number;
  rtp_spins: number;
  lines: number;
  coins: number[];
  max_stake: number;
  buy_cost_multiple: number;
  paytable: PayRow[];
  line_rows: number[][];
};

type Hit = { line: number; symbol: string; count: number; mult: number; win: number };

type SpinReply = {
  ok: boolean;
  grid: string[];
  hits: Hit[];
  scatters: number;
  wild_mult: number;
  scatter_mult: number;
  total_win: number;
  free_spins_left: number;
  is_free: boolean;
  balance?: number;
  cost: number;
};

type SymMeta = { img: string; th: string; en: string };

const SYM: Record<string, SymMeta> = {
  lady: { img: "/games/aztec/sym-lady.webp", th: "เจ้าหญิง", en: "Princess" },
  "mask-red": { img: "/games/aztec/sym-mask-red.webp", th: "หน้ากากแดง", en: "Red mask" },
  "mask-violet": { img: "/games/aztec/sym-mask-violet.webp", th: "หน้ากากม่วง", en: "Violet mask" },
  "mask-purple": { img: "/games/aztec/sym-mask-purple.webp", th: "หน้ากากม่วงเข้ม", en: "Purple mask" },
  "mask-brown": { img: "/games/aztec/sym-mask-brown.webp", th: "หน้ากากน้ำตาล", en: "Brown mask" },
  flower: { img: "/games/aztec/sym-flower.webp", th: "ดอกไม้", en: "Flower" },
  grass: { img: "/games/aztec/sym-grass.webp", th: "หญ้า", en: "Grass" },
  a: { img: "/games/aztec/sym-a.webp", th: "A", en: "A" },
  k: { img: "/games/aztec/sym-k.webp", th: "K", en: "K" },
  q: { img: "/games/aztec/sym-q.webp", th: "Q", en: "Q" },
  j: { img: "/games/aztec/sym-j.webp", th: "J", en: "J" },
  t10: { img: "/games/aztec/sym-t10.webp", th: "10", en: "10" },
  wild: { img: "/games/aztec/sym-wild.webp", th: "ไวลด์", en: "Wild" },
  scatter: { img: "/games/aztec/sym-scatter.webp", th: "สแคทเทอร์", en: "Scatter" },
};

const FALLBACK_COINS = [1, 2, 5, 10, 20, 50];

function sym(code: string | undefined): SymMeta {
  return (code && SYM[code]) || SYM.t10;
}

export function AztecGame() {
  const { lang } = useI18n();
  const th = lang === "th";
  const { profile, isAdmin } = useAuth();
  const { push } = useToast();
  const { wallet, setWallet } = useArcadeWallet(profile?.id ?? null);
  const { rows: history, reload: reloadHistory } = useRoundHistory("aztec", profile?.id ?? null);
  const idem = useIdem();

  const [info, setInfo] = useState<Info | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [coin, setCoin] = useState(10);
  // an attract grid so the cabinet is never empty before the first spin; replaced by the server's
  // grid on the first round and never sent back up.
  const [grid, setGrid] = useState<string[]>(() => [
    "k", "a", "t10",
    "mask-red", "wild", "q",
    "lady", "flower", "j",
    "mask-violet", "grass", "a",
    "k", "mask-brown", "t10",
  ]);
  const [revealed, setRevealed] = useState(5);
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);
  const [win, setWin] = useState<number | null>(null);
  const [freeLeft, setFreeLeft] = useState(0);
  const [wildMult, setWildMult] = useState(0);
  const [scatters, setScatters] = useState(0);

  useEffect(() => {
    let live = true;
    void Promise.all([supabase.rpc("tcg_aztec_public_info"), supabase.rpc("tcg_aztec_my_state")])
      .then(([i, s]) => {
        if (!live) return;
        if (i.error || !i.data) {
          setLoadFailed(true);
          return;
        }
        const next = i.data as Info;
        setInfo(next);
        setCoin((prev) => (next.coins?.includes(prev) ? prev : (next.coins?.[3] ?? next.coins?.[0] ?? 10)));
        const state = s.data as { free_spins_left?: number } | null;
        if (state && typeof state.free_spins_left === "number") setFreeLeft(state.free_spins_left);
      })
      .catch(() => {
        if (live) setLoadFailed(true);
      });
    return () => {
      live = false;
    };
  }, [profile?.id]);

  const coins = info?.coins?.length ? info.coins : FALLBACK_COINS;
  const lines = info?.lines ?? 10;
  const totalBet = coin * lines;
  const maxStake = Number(info?.max_stake ?? 2500);
  const balance = wallet;
  const inFree = freeLeft > 0;

  // The server is the authority on whether the game is published. While it is not, only an admin
  // may spin (the server enforces the same rule), so a player is told before they tap rather than
  // after a rejected round.
  const published = info ? info.enabled : true;
  const canSpin =
    Boolean(info) && !busy && (inFree || totalBet <= maxStake) && (published || Boolean(isAdmin));
  const canAfford = inFree || (Boolean(profile) && (balance === null || balance >= totalBet));

  const winCells = useMemo(() => {
    const map: Record<string, "gold" | "silver"> = {};
    if (!info || hits.length === 0) return map;
    for (const hit of hits) {
      const rowList = info.line_rows?.[hit.line - 1] ?? [];
      const frame: "gold" | "silver" = hit.count >= 5 ? "gold" : "silver";
      for (let reel = 0; reel < hit.count; reel += 1) {
        const row = rowList[reel];
        if (!row) continue;
        const key = `${reel}-${row - 1}`;
        if (frame === "gold" || !map[key]) map[key] = frame;
      }
    }
    return map;
  }, [hits, info]);

  const spin = useCallback(async () => {
    if (busy || !info) return;
    if (!inFree && !profile) {
      push(th ? "เข้าสู่ระบบก่อนเล่น" : "Please sign in to play", "error");
      return;
    }
    const key = idem.take();
    setBusy(true);
    setRevealed(0);
    setHits([]);
    setWin(null);
    sfx.spinStart();
    const startedAt = Date.now();
    const { data, error } = await supabase.rpc("tcg_aztec_spin", { p_coin: coin, p_idem: key });
    if (error) {
      setBusy(false);
      setRevealed(5);
      push(originalsError(error.message, th), "error");
      return;
    }
    const reply = data as SpinReply;
    idem.clear();
    // keep the reels moving for at least one visible cycle, then stop them left to right
    await new Promise((resolve) => setTimeout(resolve, Math.max(0, 560 - (Date.now() - startedAt))));
    setGrid(reply.grid?.length === 15 ? reply.grid : grid);
    for (let column = 1; column <= 5; column += 1) {
      await new Promise((resolve) => setTimeout(resolve, 85));
      setRevealed(column);
      sfx.wheelStop();
    }
    setHits(reply.hits ?? []);
    setScatters(Number(reply.scatters ?? 0));
    setWin(Number(reply.total_win ?? 0));
    setWildMult(Number(reply.wild_mult ?? 0));
    setFreeLeft(Number(reply.free_spins_left ?? 0));
    if (typeof reply.balance === "number") setWallet(reply.balance);
    const paid = Number(reply.total_win ?? 0);
    if (paid >= totalBet * 20) sfx.win(true);
    else if (paid > 0) sfx.win(false);
    else sfx.lose();
    setBusy(false);
    void reloadHistory({ keepOnEmpty: true });
  }, [busy, coin, grid, idem, inFree, info, profile, push, reloadHistory, setWallet, th, totalBet]);

  const buyFeature = useCallback(async () => {
    if (busy || !info) return;
    if (!profile) {
      push(th ? "เข้าสู่ระบบก่อนเล่น" : "Please sign in to play", "error");
      return;
    }
    const key = idem.take();
    setBusy(true);
    const { data, error } = await supabase.rpc("tcg_aztec_buy", { p_coin: coin, p_idem: key });
    setBusy(false);
    if (error) {
      push(originalsError(error.message, th), "error");
      return;
    }
    const reply = data as { free_spins_left?: number; balance?: number };
    idem.clear();
    setFreeLeft(Number(reply.free_spins_left ?? 10));
    if (typeof reply.balance === "number") setWallet(reply.balance);
    sfx.cashout();
    push(th ? "ซื้อฟรีสปินแล้ว 10 ตา" : "Feature bought — 10 free spins", "success");
    void reloadHistory({ keepOnEmpty: true });
  }, [busy, coin, idem, info, profile, push, reloadHistory, setWallet, th]);

  const columns = useMemo(
    () => Array.from({ length: 5 }, (_, column) => grid.slice(column * 3, column * 3 + 3)),
    [grid],
  );

  const online = info?.enabled !== false;
  const bannerText = win && win > 0 ? `+${fmt(win)}` : null;

  const stage = (
    <div className="azt-stage">
      <img className="azt-bg" src="/games/aztec/bg-landscape.webp" alt="" aria-hidden="true" />
      <div className="azt-veil" aria-hidden="true" />
      <div className="azt-cabinet">
        <img
          className="azt-logo"
          src={th ? "/games/aztec/logo-th.webp" : "/games/aztec/logo-en.webp"}
          alt={th ? "สมบัติแห่งแอซเท็ก" : "Treasures of Aztec"}
        />

        <div className="azt-window">
          {inFree ? (
            <div className="azt-badge">
              <span>{th ? "ฟรีสปิน" : "FREE SPINS"}</span>
              <span className="font-mono">{freeLeft}</span>
            </div>
          ) : null}
          {inFree && wildMult > 0 ? (
            <div className="azt-mult">WILD ×{wildMult}</div>
          ) : null}

          <div className="azt-grid" role="img" aria-label={th ? "วงล้อ 5×3" : "5×3 reel grid"}>
            {columns.map((cells, column) => (
              <div className="azt-col" key={column}>
                {cells.map((code, row) => {
                  const spinning = column >= revealed;
                  const frame = winCells[`${column}-${row}`];
                  return (
                    <div
                      key={row}
                      className={cn(
                        "azt-cell",
                        spinning && "is-spinning",
                        !spinning && "is-landed",
                        frame === "gold" && "is-win-gold",
                        frame === "silver" && "is-win-silver",
                      )}
                    >
                      <img className="azt-sym" src={sym(code).img} alt={spinning ? "" : sym(code)[th ? "th" : "en"]} />
                      {frame ? (
                        <img
                          className="azt-frame"
                          src={`/games/aztec/frame-${frame}.webp`}
                          alt=""
                          aria-hidden="true"
                        />
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          {bannerText ? (
            <div className="azt-winline" aria-live="polite">
              {bannerText}
              {scatters >= 3 ? ` · ${scatters} ${th ? "สแคทเทอร์" : "scatters"}` : ""}
            </div>
          ) : null}
        </div>

        <div className="flex w-full max-w-[460px] items-center justify-between px-1 text-[11px] text-white/55">
          <span>
            {th ? "เดิมพัน" : "Bet"} <span className="font-mono text-white/80">{fmt(totalBet)}</span>
          </span>
          <span className="flex items-center gap-2">
            <span>{lines} {th ? "ไลน์" : "lines"}</span>
            <span className="text-white/25">·</span>
            <span className="font-mono">RTP {Number(info?.rtp ?? 0).toFixed(1)}%</span>
          </span>
        </div>
      </div>
    </div>
  );

  const panel = (
    <Card className="flex flex-col gap-3 p-4">
      <BalanceLine balance={balance} demo={false} th={th} />

      <div>
        <div className="mb-1.5 flex items-center justify-between text-[12px] font-semibold uppercase tracking-[0.14em] text-white/40">
          <span>{th ? "เหรียญต่อไลน์" : "Coin per line"}</span>
          <span className="font-mono text-white/60">{th ? "รวม" : "total"} {fmt(totalBet)}</span>
        </div>
        <div className="azt-coins">
          {coins.map((value) => (
            <button
              key={value}
              type="button"
              className="azt-coin"
              data-on={coin === value}
              disabled={busy || inFree}
              onClick={() => {
                setCoin(value);
                sfx.tick();
              }}
            >
              {value}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        className={cn("azt-spin", inFree && "azt-spin--free")}
        disabled={!canSpin || !canAfford}
        onClick={() => void spin()}
      >
        {busy
          ? th
            ? "กำลังหมุน…"
            : "Spinning…"
          : inFree
            ? `${th ? "ฟรีสปิน" : "Free spin"} (${freeLeft})`
            : th
              ? "หมุน"
              : "Spin"}
      </button>

      <button
        type="button"
        className="azt-buy"
        disabled={busy || inFree || !profile || (balance !== null && balance < totalBet * (info?.buy_cost_multiple ?? 80))}
        onClick={() => void buyFeature()}
      >
        {th ? "ซื้อฟรีสปิน" : "Buy feature"} · {fmt(totalBet * (info?.buy_cost_multiple ?? 80))}
      </button>

      {!profile ? (
        <p className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2.5 text-center text-sm text-white/55">
          {th ? "เข้าสู่ระบบเพื่อเล่นด้วยพอยต์" : "Sign in to play for points"}
        </p>
      ) : !online ? (
        <p className="rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-3 py-2.5 text-center text-xs text-amber-200/80">
          {th
            ? "เกมนี้ยังไม่เปิดให้ผู้เล่นทั่วไป — ผู้ดูแลสามารถทดลองได้"
            : "Not published yet — the operator can still play. Publish it from Admin → Games."}
        </p>
      ) : null}

      <details className="rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-white/60">
          {th ? "ตารางการจ่าย" : "Paytable"}
        </summary>
        <table className="azt-pay mt-2">
          <thead>
            <tr>
              <th />
              <th>3</th>
              <th>4</th>
              <th>5</th>
            </tr>
          </thead>
          <tbody>
            {(info?.paytable ?? []).map((row) => (
              <tr key={row.code}>
                <td>
                  <img src={sym(row.code).img} alt={row.code} /> {sym(row.code)[th ? "th" : "en"]}
                </td>
                {/* pays are multiples of the line bet — show them as multiples of the total bet */}
                <td>×{(Number(row.pay3) / lines).toFixed(1)}</td>
                <td>×{(Number(row.pay4) / lines).toFixed(1)}</td>
                <td>×{(Number(row.pay5) / lines).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="azt-note mt-2">
          {th
            ? "ไวลด์แทนได้ทุกสัญลักษณ์ยกเว้นสแคทเทอร์ · ในฟรีสปินไวลด์คูณไลน์ที่ชนะ ×2 ×3 หรือ ×5 · สแคทเทอร์ 3/4/5 ตัวได้ 10/12/15 ฟรีสปินและจ่าย ×1/×4/×20 ของเดิมพันรวม"
            : "Wild substitutes for every symbol except the scatter · in free spins each wild multiplies its line ×2, ×3 or ×5 · 3/4/5 scatters pay ×1/×4/×20 of the total bet and award 10/12/15 free spins"}
        </p>
      </details>

      <p className="azt-note">
        {th
          ? `RTP ${Number(info?.rtp ?? 0).toFixed(1)}% วัดจากการจำลอง ${fmt(Number(info?.rtp_spins ?? 0))} สปินบนเซิร์ฟเวอร์ · ผลลัพธ์ทุกรอบคำนวณและจ่ายฝั่งเซิร์ฟเวอร์`
          : `RTP ${Number(info?.rtp ?? 0).toFixed(1)}% measured over ${fmt(Number(info?.rtp_spins ?? 0))} simulated spins on the server · every round is drawn and paid server-side`}
      </p>

      {loadFailed ? (
        <p className="rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-3 py-2 text-xs text-rose-200">
          {th ? "โหลดกติกาเกมไม่สำเร็จ ลองรีเฟรช" : "Could not load the game rules — please refresh"}
        </p>
      ) : null}

      <Link
        href="/games"
        className="text-center text-xs font-semibold text-white/40 underline-offset-4 hover:text-white/70 hover:underline"
      >
        {th ? "กลับไปรวมเกม" : "Back to all games"}
      </Link>
    </Card>
  );

  return (
    <ArcadeLayout
      compactLayout
      playModeDisabled
      title={th ? "สมบัติแห่งแอซเท็ก" : "Treasures of Aztec"}
      sub={
        th
          ? "สล็อต 5×3 สิบไลน์ ไวลด์คูณในฟรีสปิน"
          : "A 5×3 slot with ten paylines and multiplying wilds in the free spins"
      }
      stage={stage}
      panel={panel}
      below={
        <ArcadeHistory
          compact
          rows={history}
          th={th}
          detail={(row) => {
            const d = row.detail as { is_free?: boolean; total_win?: number } | null;
            return `${fmt(row.stake_value)} → ${fmt(row.payout_value)}${d?.is_free ? (th ? " · ฟรีสปิน" : " · free spin") : ""}`;
          }}
        />
      }
      mobileBar={
        <MobilePlayBar
          result={win && win > 0 ? { won: true, text: `+${fmt(win)}` } : null}
          label={inFree ? (th ? "ฟรีสปิน" : "Free spins") : th ? "เดิมพัน" : "Bet"}
          value={inFree ? `${freeLeft}` : `${fmt(totalBet)} ${th ? "พอยต์" : "pts"}`}
          actionLabel={inFree ? (th ? "หมุนฟรี" : "Free spin") : th ? "หมุน" : "Spin"}
          onAction={() => void spin()}
          disabled={!canSpin || !canAfford}
          loading={busy}
        />
      }
    />
  );
}

