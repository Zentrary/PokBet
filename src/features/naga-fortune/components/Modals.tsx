"use client";

/**
 * Naga Fortune — dialogs.
 *
 * One sheet component, one backdrop, every panel inside: paytable, rules, history, session stats,
 * settings and the feature-buy confirmation. Each sheet owns its scroll area, so a paytable on a
 * 360px phone never pushes the cabinet out of the viewport.
 */

import { useEffect, useMemo } from "react";
import {
  ArrowLeftRight,
  Award,
  CircleDollarSign,
  Flame,
  Info,
  Settings2,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import {
  FEATURE_BUY_COST_X,
  FREE_SPINS_AWARD,
  JACKPOTS,
  RULES,
  SCATTER_PAY,
  SYMBOLS,
  WAY_COUNT,
  WILD_MULTIPLIERS,
  buyPrice,
  money,
  points,
  wayPay,
  type JackpotKey,
  type SymbolId,
} from "../lib/math-model";
import { PAYTABLE_SYMBOLS, useGame } from "../lib/fsm";

function Swatch({ symbol, size = 34 }: { symbol: SymbolId; size?: number }) {
  const palette = SYMBOLS[symbol].palette;
  return (
    <span
      className="grid shrink-0 place-items-center rounded-lg border"
      style={{
        width: size,
        height: size,
        borderColor: `${palette.accent}55`,
        background: `radial-gradient(circle at 32% 28%, ${palette.light}, ${palette.base} 55%, ${palette.dark})`,
        boxShadow: `0 0 14px ${palette.base}44 inset`,
      }}
      aria-hidden
    >
      <span className="text-[9px] font-black text-white/80">
        {symbol === "PEARL" ? "◉" : symbol === "WILD" ? "N" : symbol.slice(0, 2)}
      </span>
    </span>
  );
}

function Sheet({
  title,
  subtitle,
  icon,
  onClose,
  children,
  width = "max-w-lg",
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  width?: string;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#02100f]/80 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        className="absolute inset-0"
        onClick={onClose}
        role="presentation"
        aria-hidden
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 flex max-h-[88dvh] w-full ${width} flex-col overflow-hidden rounded-t-3xl border border-amber-300/30 bg-gradient-to-b from-[#072a2c] to-[#041b1e] shadow-[0_-10px_60px_rgba(0,0,0,.6)] sm:rounded-3xl`}
      >
        <header className="flex items-center gap-3 border-b border-amber-300/20 px-4 py-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-amber-300/15 text-amber-200">
            {icon ?? <Info size={18} />}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-black tracking-wide text-amber-100">{title}</h2>
            {subtitle ? <p className="truncate text-[10px] text-teal-200/70">{subtitle}</p> : null}
          </div>
          <button
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/10 text-teal-100/80 transition hover:bg-white/10"
            aria-label="ปิด / close"
          >
            <X size={16} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
      </section>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-[11px]">
      <span className="text-teal-100/80">{label}</span>
      <span className="font-black text-amber-100">{value}</span>
    </div>
  );
}

function Paytable() {
  return (
    <div className="space-y-3">
      <p className="rounded-xl border border-amber-300/20 bg-amber-300/5 px-3 py-2 text-[10px] leading-relaxed text-teal-100/85">
        จ่ายเมื่อสัญลักษณ์อยู่ติดกันจากรีลซ้ายสุด · แต่ละเวย์คิดที่ 1/20 ของเดิมพัน · {WAY_COUNT} เวย์
        <br />
        <span className="text-teal-200/60">
          Pays for adjacent reels from the leftmost column · each way is worth 1/20 of the stake ·{" "}
          {WAY_COUNT} ways
        </span>
      </p>
      <div className="overflow-hidden rounded-2xl border border-white/10">
        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-2 bg-white/[0.06] px-3 py-2 text-[10px] font-black uppercase tracking-wide text-teal-200/80">
          <span>สัญลักษณ์</span>
          <span>3</span>
          <span>4</span>
          <span>5</span>
        </div>
        {PAYTABLE_SYMBOLS.map((symbol, index) => (
          <div
            key={symbol}
            className={`grid grid-cols-[1fr_auto_auto_auto] items-center gap-2 px-3 py-2 text-[11px] ${
              index % 2 ? "bg-white/[0.02]" : ""
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <Swatch symbol={symbol} size={28} />
              <span className="min-w-0">
                <span className="block truncate font-bold text-teal-50">{SYMBOLS[symbol].name[0]}</span>
                <span className="block truncate text-[9px] text-teal-200/60">{SYMBOLS[symbol].name[1]}</span>
              </span>
            </span>
            {[3, 4, 5].map((reels) => (
              <span key={reels} className="tabular-nums font-black text-amber-100">
                {wayPay(symbol, reels).toFixed(2)}
              </span>
            ))}
          </div>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2 text-[11px] font-black text-amber-100">
            <Swatch symbol="WILD" size={26} /> Naga Wild
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-teal-100/75">
            แทนทุกสัญลักษณ์ยกเว้นไข่มุก · ตัวคูณ x{WILD_MULTIPLIERS.join(" / x")}
            <br />
            <span className="text-teal-200/60">
              Substitutes everything except the pearl · multipliers x{WILD_MULTIPLIERS.join(" / x")}
            </span>
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center gap-2 text-[11px] font-black text-amber-100">
            <Swatch symbol="PEARL" size={26} /> Naga Pearl
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-teal-100/75">
            3/4/5 ตัว = {FREE_SPINS_AWARD[3]}/{FREE_SPINS_AWARD[4]}/{FREE_SPINS_AWARD[5]} ฟรีสปิน · จ่าย x
            {SCATTER_PAY[3]}/x{SCATTER_PAY[4]}/x{SCATTER_PAY[5]} ของเดิมพัน
            <br />
            <span className="text-teal-200/60">
              3/4/5 award {FREE_SPINS_AWARD[3]}/{FREE_SPINS_AWARD[4]}/{FREE_SPINS_AWARD[5]} free spins · pays x
              {SCATTER_PAY[3]}/x{SCATTER_PAY[4]}/x{SCATTER_PAY[5]} the stake
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}

function Rules() {
  return (
    <div className="space-y-2.5">
      {RULES.map((rule) => (
        <article key={rule.title[0]} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          <h3 className="text-[11px] font-black text-amber-100">{rule.title[0]}</h3>
          <p className="mt-1 text-[10px] leading-relaxed text-teal-100/80">{rule.body[0]}</p>
          <p className="mt-0.5 text-[9px] leading-relaxed text-teal-200/55">{rule.body[1]}</p>
        </article>
      ))}
    </div>
  );
}

function History() {
  const history = useGame((state) => state.history);
  if (history.length === 0) {
    return <p className="py-8 text-center text-[11px] text-teal-200/60">ยังไม่มีรอบที่เล่น · No rounds yet</p>;
  }
  return (
    <div className="space-y-1.5">
      {history.map((entry) => (
        <div
          key={entry.id}
          className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[10px]"
        >
          <span
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[8px] font-black ${
              entry.win > 0 ? "bg-amber-300/20 text-amber-100" : "bg-white/5 text-teal-200/60"
            }`}
          >
            {entry.mode === "free" ? "FS" : entry.mode === "buy" ? "BUY" : "SP"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-teal-50">
              {entry.win > 0 ? `+${points(entry.win)}` : "—"}
              <span className="ml-1 text-[9px] text-teal-200/60">
                {entry.x.toFixed(2)}x · bet {entry.bet}
              </span>
            </p>
            <p className="text-[8px] text-teal-200/45">
              {new Date(entry.at).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} ·
              tumbles {entry.tumbles} · ladder x{entry.topMultiplier}
            </p>
          </div>
          {entry.jackpot ? <span className="text-[9px] font-black text-amber-300">JP</span> : null}
        </div>
      ))}
    </div>
  );
}

function Stats() {
  const stats = useGame((state) => state.stats);
  const rtp = stats.wagered > 0 ? (stats.returned / stats.wagered) * 100 : 0;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Row label="สปิน / Spins" value={points(stats.spins)} />
        <Row label="ชนะ / Wins" value={points(stats.wins)} />
        <Row label="ทุมเบิล / Tumbles" value={points(stats.tumbles)} />
        <Row label="ฟรีสปิน / Free spins" value={points(stats.freeSpins)} />
        <Row label="เดิมพันรวม / Wagered" value={points(stats.wagered)} />
        <Row label="รับคืนรวม / Returned" value={points(stats.returned)} />
        <Row label="RTP เซสชัน / Session" value={`${rtp.toFixed(1)}%`} />
        <Row label="ดีที่สุด / Best" value={`${stats.bestX.toFixed(1)}x`} />
      </div>
      <p className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-[9px] leading-relaxed text-teal-200/55">
        RTP ของเซสชันเป็นค่าที่วัดได้จริงจากรอบที่คุณเล่น ไม่ใช่การรับประกันผลตอบแทน ·
        Session RTP is measured from your own rounds; it is not a promise of future returns.
      </p>
    </div>
  );
}

function Settings() {
  const soundOn = useGame((state) => state.soundOn);
  const turbo = useGame((state) => state.turbo);
  const toggleSound = useGame((state) => state.toggleSound);
  const toggleTurbo = useGame((state) => state.toggleTurbo);
  const resetWallet = useGame((state) => state.resetWallet);
  const close = useGame((state) => state.openModal);

  return (
    <div className="space-y-2">
      <button
        onClick={toggleSound}
        className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[11px]"
      >
        <span className="text-teal-100/85">เสียง / Sound</span>
        <span className={`font-black ${soundOn ? "text-amber-200" : "text-teal-200/50"}`}>
          {soundOn ? "เปิด / ON" : "ปิด / OFF"}
        </span>
      </button>
      <button
        onClick={toggleTurbo}
        className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-[11px]"
      >
        <span className="text-teal-100/85">โหมดเร็ว / Turbo</span>
        <span className={`font-black ${turbo ? "text-amber-200" : "text-teal-200/50"}`}>
          {turbo ? "เปิด / ON" : "ปิด / OFF"}
        </span>
      </button>
      <button
        onClick={() => {
          if (window.confirm("รีเซ็ตกระเป๋าทดลองเป็น 10,000 พอยต์?")) {
            resetWallet();
            close(null);
          }
        }}
        className="flex w-full items-center justify-between rounded-xl border border-rose-400/30 bg-rose-500/10 px-3 py-2.5 text-[11px] text-rose-100"
      >
        <span>รีเซ็ตกระเป๋าทดลอง / Reset demo wallet</span>
        <ArrowLeftRight size={14} />
      </button>
      <p className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 text-[9px] leading-relaxed text-teal-200/55">
        เกมนี้เป็นเดโมบนเบราว์เซอร์ ยอดคงเหลือเก็บในเครื่องของคุณและไม่ผูกกับกระเป๋าพอยต์จริง ·
        This is a browser demo; the balance is stored locally and is not the site wallet.
      </p>
    </div>
  );
}

function Jackpots() {
  const jackpots = useGame((state) => state.jackpots);
  return (
    <div className="grid grid-cols-2 gap-2">
      {(Object.keys(JACKPOTS) as JackpotKey[]).map((key) => (
        <div key={key} className="rounded-2xl border border-white/10 bg-white/[0.03] p-2.5">
          <p className="text-[9px] font-black uppercase tracking-wide" style={{ color: JACKPOTS[key].colour }}>
            {JACKPOTS[key].label[0]}
          </p>
          <p className="text-sm font-black tabular-nums text-amber-100">{money(jackpots[key])}</p>
        </div>
      ))}
    </div>
  );
}

export function Modals({ onBuy, busy }: { onBuy: () => void; busy: boolean }) {
  const modal = useGame((state) => state.modal);
  const close = useGame((state) => state.openModal);
  const bet = useGame((state) => state.bet);
  const balance = useGame((state) => state.balance);
  const freeSpinsLeft = useGame((state) => state.freeSpinsLeft);
  const freeSpinsTotal = useGame((state) => state.freeSpinsTotal);
  const ladder = useGame((state) => state.ladder);
  const price = useMemo(() => buyPrice(bet), [bet]);

  if (!modal) return null;
  const onClose = () => close(null);

  if (modal === "paytable") {
    return (
      <Sheet title="ตารางจ่าย · Paytable" subtitle={`${WAY_COUNT} ways · RTP 96.2%`} icon={<CircleDollarSign size={18} />} onClose={onClose} width="max-w-2xl">
        <Paytable />
      </Sheet>
    );
  }
  if (modal === "rules") {
    return (
      <Sheet title="กติกาเกม · How to play" subtitle="243 ways · tumble · free spins" icon={<Info size={18} />} onClose={onClose}>
        <Rules />
      </Sheet>
    );
  }
  if (modal === "history") {
    return (
      <Sheet title="ประวัติรอบ · Round history" subtitle="30 รอบล่าสุด · last 30 rounds" icon={<Trophy size={18} />} onClose={onClose}>
        <History />
      </Sheet>
    );
  }
  if (modal === "stats") {
    return (
      <Sheet title="สถิติเซสชัน · Session stats" subtitle="measured, not promised" icon={<Award size={18} />} onClose={onClose}>
        <div className="space-y-3">
          <Stats />
          <Jackpots />
        </div>
      </Sheet>
    );
  }
  if (modal === "settings") {
    return (
      <Sheet title="ตั้งค่า · Settings" subtitle="sound · turbo · demo wallet" icon={<Settings2 size={18} />} onClose={onClose}>
        <Settings />
      </Sheet>
    );
  }
  if (modal === "buy") {
    return (
      <Sheet title="ซื้อฟรีสปิน · Buy free spins" subtitle={`${FEATURE_BUY_COST_X}× stake`} icon={<Flame size={18} />} onClose={onClose}>
        <div className="space-y-3">
          <div className="rounded-2xl border border-amber-300/25 bg-amber-300/5 p-3 text-center">
            <p className="text-[10px] uppercase tracking-widest text-amber-200/80">ราคา / Price</p>
            <p className="text-2xl font-black text-amber-100">{points(price)} พอยต์</p>
            <p className="text-[10px] text-teal-200/65">
              เดิมพัน {points(bet)} × {FEATURE_BUY_COST_X} · ยอดคงเหลือ {points(balance)}
            </p>
          </div>
          <ul className="space-y-1 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-[10px] text-teal-100/80">
            <li>• รับประกัน {FREE_SPINS_AWARD[3]} ฟรีสปิน</li>
            <li>• ตัวคูณไต่ขึ้นทุกครั้งที่ชนะและไม่รีเซ็ต (สูงสุด x50)</li>
            <li>• ตัวคูณไวลด์ x{WILD_MULTIPLIERS.join(" / x")} ทำงานเต็มที่</li>
            <li className="text-teal-200/55">
              Guaranteed {FREE_SPINS_AWARD[3]} free spins · persistent ladder · wild multipliers x
              {WILD_MULTIPLIERS.join(" / x")}
            </li>
          </ul>
          <button
            disabled={busy || balance < price}
            onClick={() => {
              close(null);
              onBuy();
            }}
            className="w-full rounded-2xl bg-gradient-to-r from-amber-300 to-amber-500 px-4 py-3 text-sm font-black text-[#03211f] shadow-lg transition disabled:cursor-not-allowed disabled:opacity-40"
          >
            {balance < price ? "พอยต์ไม่พอ / Not enough points" : `ยืนยันซื้อ · Buy for ${points(price)}`}
          </button>
        </div>
      </Sheet>
    );
  }
  if (modal === "freeSpins") {
    return (
      <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center p-4">
        <div className="w-full max-w-sm rounded-3xl border-2 border-amber-300/60 bg-gradient-to-b from-[#0a3b34]/95 to-[#04181b]/95 p-5 text-center shadow-[0_0_80px_rgba(255,200,80,.35)]">
          <p className="text-[10px] font-black uppercase tracking-[0.3em] text-amber-200/80">Naga&apos;s gift</p>
          <h2 className="mt-1 text-2xl font-black text-amber-100">ฟรีสปิน!</h2>
          <p className="mt-1 text-4xl font-black tabular-nums text-white">{freeSpinsLeft || freeSpinsTotal}</p>
          <p className="mt-1 text-[10px] text-teal-100/75">
            ตัวคูณเริ่มที่ x{ladder} และเพิ่มขึ้นทุกครั้งที่ชนะ
            <br />
            <span className="text-teal-200/55">The ladder starts at x{ladder} and grows on every win</span>
          </p>
          <div className="mt-3 flex justify-center gap-1">
            {Array.from({ length: 5 }).map((_, index) => (
              <Sparkles key={index} size={14} className="text-amber-300/80" />
            ))}
          </div>
        </div>
      </div>
    );
  }
  return null;
}
