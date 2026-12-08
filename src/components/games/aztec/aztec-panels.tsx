"use client";
/* All art is already bundled user-supplied media; no reference-site runtime/assets are fetched. */
/* eslint-disable @next/next/no-img-element */
import { useEffect, useId, useRef, useState, type RefObject } from "react";
import {
  ChartNoAxesCombined,
  ChevronLeft,
  History,
  Info,
  LogOut,
  Music2,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  amount,
  CAP,
  MAX_EVALUATIONS,
  NAMES,
  PAYING,
  TABLE,
  type Bet,
  type RecordEntry,
} from "@/lib/aztec";
import {
  bangkokDay,
  betChoices,
  betForTotal,
  historyView,
  type HistoryRange,
} from "@/lib/aztec-ui";
export type AztecPanel =
  | "wallet"
  | "exit"
  | "menu"
  | "bet"
  | "rules"
  | "paytable"
  | "history"
  | "bonus"
  | "auto"
  | null;
const money = (n: number) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
const art = (name: string, className?: string) => (
  <img
    className={className}
    src={`/games/aztec/media/${name}.webp`}
    alt=""
    draggable={false}
  />
);

function Wheel({
  label,
  values,
  value,
  onSelect,
  format,
  disabled = false,
}: {
  label: string;
  values: number[];
  value: number;
  onSelect: (n: number) => void;
  format?: (n: number) => string;
  disabled?: boolean;
}) {
  const id = useId(),
    node = useRef<HTMLDivElement>(null),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null),
    programmatic = useRef(false);
  useEffect(() => {
    const index = values.indexOf(value);
    if (index < 0 || !node.current) return;
    if (timer.current) clearTimeout(timer.current);
    programmatic.current = true;
    const frame = requestAnimationFrame(() => {
      if (node.current) node.current.scrollTop = index * 42;
    });
    timer.current = setTimeout(() => {
      programmatic.current = false;
    }, 150);
    return () => {
      cancelAnimationFrame(frame);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [value, values.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div
      ref={node}
      className="aztec-wheel"
      role="listbox"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-activedescendant={`${id}-${values.indexOf(value)}`}
      onKeyDown={(e) => {
        if (disabled) return;
        const i = values.indexOf(value);
        let next = i;
        if (e.key === "ArrowDown") next = Math.min(values.length - 1, i + 1);
        else if (e.key === "ArrowUp") next = Math.max(0, i - 1);
        else if (e.key === "Home") next = 0;
        else if (e.key === "End") next = values.length - 1;
        else return;
        e.preventDefault();
        if (values[next] !== undefined) onSelect(values[next]);
      }}
      onScroll={() => {
        if (disabled || programmatic.current) return;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const i = Math.max(
            0,
            Math.min(
              values.length - 1,
              Math.round((node.current?.scrollTop ?? 0) / 42),
            ),
          );
          if (values[i] !== undefined && values[i] !== value)
            onSelect(values[i]);
        }, 160);
      }}
    >
      {values.map((n, i) => (
        <button
          id={`${id}-${i}`}
          role="option"
          aria-selected={n === value}
          tabIndex={-1}
          type="button"
          disabled={disabled}
          key={n}
          className={n === value ? "selected" : ""}
          onClick={() => onSelect(n)}
        >
          {format ? format(n) : n}
        </button>
      ))}
    </div>
  );
}

type Props = {
  modal: AztecPanel;
  setModal: (v: AztecPanel) => void;
  dialogRef: RefObject<HTMLDialogElement | null>;
  draft: Bet;
  setDraft: (b: Bet) => void;
  bet: Bet;
  balance: number;
  records: RecordEntry[];
  real: boolean;
  maxStake: number;
  scale: number;
  revision?: number;
  busy: boolean;
  pending: boolean;
  sound: boolean;
  music: boolean;
  autoRemaining: number;
  onSound: () => void;
  onMusic: () => void;
  onRefill: () => void;
  onBonus: () => void;
  onConfirmBet: () => void;
  onExit: () => void;
  onAuto: (count: number) => void;
  onStopAuto: () => void;
};
export function AztecPanels({ dialogRef, ...p }: Props) {
  const { lang } = useI18n();
  const th = lang === "th",
    t = (a: string, b: string) => (th ? a : b);
  const [exitRequested, setExit] = useState(false),
    [range, setRange] = useState<HistoryRange>("today"),
    [from, setFrom] = useState(() => bangkokDay()),
    [to, setTo] = useState(() => bangkokDay()),
    [count, setCount] = useState(10);
  const exit = exitRequested || p.modal === "exit";
  const cancel = useRef<HTMLButtonElement>(null),
    exitTrigger = useRef<HTMLButtonElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const choices = betChoices(p.real, p.maxStake),
    totals = [...new Set(choices.map(amount))];
  const history = historyView(p.records, range, from, to);
  const page =
    p.modal === "rules" || p.modal === "paytable" || p.modal === "history";
  const locked = p.busy || p.pending || p.autoRemaining > 0;
  const validBet = choices.some(
    (b) => b.coin === p.draft.coin && b.level === p.draft.level,
  );
  const labels: Record<Exclude<AztecPanel, null>, string> = {
    wallet: t("กระเป๋าเงิน", "Wallet"),
    exit: t("ออกจากเกม", "Exit game"),
    menu: t("เมนูเกม", "Game menu"),
    bet: t("ตัวเลือกเดิมพัน", "Bet options"),
    rules: t("กติกาของเกม", "Game rules"),
    paytable: t("ตารางการจ่ายรางวัล", "Paytable"),
    history: t("ประวัติเกม", "Game history"),
    bonus: t("ชมโบนัสทดลอง", "Demo bonus preview"),
    auto: t("รอบหมุนอัตโนมัติ", "Automatic spins"),
  };
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
  }, [p.modal]);
  useEffect(() => {
    if (exit) cancel.current?.focus();
  }, [exit]);
  const dismissExit = () => {
    setExit(false);
    if (p.modal === "exit") p.setModal(null);
    else requestAnimationFrame(() => exitTrigger.current?.focus());
  };
  const askExit = (target: HTMLButtonElement) => {
    exitTrigger.current = target;
    setExit(true);
  };
  const hud = (
    <div className="aztec-panel-hud">
      <span>
        <UserRound size={17} />
        {money(p.balance)}
      </span>
      <small>{p.real ? "WALLET" : "DEMO"}</small>
      <span>{money(amount(p.bet))}</span>
    </div>
  );
  return (
    <dialog
      ref={dialogRef}
      data-aztec-panel={p.modal ?? "closed"}
      className={`aztec-dialog aztec-panel ${page ? "aztec-panel-page" : "aztec-panel-sheet"} ${p.modal === "bet" ? "bet-sheet" : ""}`}
      aria-labelledby="aztec-dialog-title"
      onCancel={(e) => {
        if (exit) {
          e.preventDefault();
          dismissExit();
        } else p.setModal(null);
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !exit) p.setModal(null);
      }}
    >
      <div className="aztec-dialog-content" inert={exit}>
        <header>
          <button
            type="button"
            onClick={() => p.setModal(null)}
            aria-label={t("กลับสู่เกม", "Back to game")}
          >
            <ChevronLeft />
          </button>
          <h2 id="aztec-dialog-title">{labels[p.modal ?? "menu"]}</h2>
          <button
            type="button"
            onClick={() => p.setModal(null)}
            aria-label={t("ปิดหน้าต่าง", "Close dialog")}
          >
            <X />
          </button>
        </header>
        <div ref={body} className="aztec-dialog-body">
          {(p.modal === "wallet" || p.modal === "exit") && (
            <div className="aztec-wallet aztec-cash-wallet">
              <div className="aztec-avatar">
                <UserRound />
              </div>
              <span>
                {p.real
                  ? t("กระเป๋าเว็บ (พอยต์)", "SITE WALLET (POINTS)")
                  : t("กระเป๋าเครดิตทดลอง", "DEMO CREDIT WALLET")}
              </span>
              <strong>{money(p.balance)}</strong>
              <small>
                {p.real
                  ? t(
                      "ยอดจริงจากกระเป๋าเว็บ · ไม่ใช่หน้าโปรไฟล์",
                      "Real site-wallet balance · not a profile page",
                    )
                  : t(
                      "เครดิตทดลองไม่มีมูลค่าเงินจริง",
                      "Demo credits have no cash value",
                    )}
              </small>
              {!p.real && (
                <button
                  className="aztec-wallet-refill"
                  type="button"
                  disabled={locked}
                  onClick={p.onRefill}
                >
                  {t("เติมเครดิตฟรี", "FREE DEMO REFILL")}
                </button>
              )}
              <button
                className="aztec-wallet-music"
                type="button"
                aria-pressed={p.music}
                onClick={p.onMusic}
              >
                <Music2 size={16} />
                {p.music ? t("ปิดเพลง", "MUSIC OFF") : t("เปิดเพลง", "MUSIC ON")}
              </button>
            </div>
          )}
          {p.modal === "menu" && (
            <div className="aztec-menu-shortcuts">
              <button type="button" onClick={() => p.setModal("wallet")}>
                {t("กระเป๋าเงิน", "Wallet")}
              </button>
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  p.setDraft(p.bet);
                  p.setModal("bet");
                }}
              >
                {t("ตั้งค่าเดิมพัน", "Bet options")}
              </button>
              <button
                type="button"
                disabled={p.real || locked}
                onClick={() => p.setModal("auto")}
              >
                {t("หมุนอัตโนมัติ", "Automatic spins")}
              </button>
              <button type="button" aria-pressed={p.music} onClick={p.onMusic}>
                {p.music ? t("ปิดเพลง", "Music off") : t("เปิดเพลง", "Music on")}
              </button>
            </div>
          )}
          {p.modal === "bet" && (
            <>
              <div className="aztec-bet-headings">
                <span>{t("ขนาดเดิมพัน", "Coin size")}</span>
                <span>{t("ระดับเดิมพัน", "Level")}</span>
                <span>{t("เดิมพันหลัก", "Base")}</span>
                <span>{t("จำนวนเดิมพัน", "Total")}</span>
              </div>
              <div className="aztec-bet-wheels aztec-functional-wheels">
                <Wheel
                  label={t("ขนาดเดิมพัน", "Coin size")}
                  values={[...new Set(choices.map((b) => b.coin))]}
                  value={p.draft.coin}
                  disabled={locked}
                  format={(n) => n.toFixed(2)}
                  onSelect={(coin) => {
                    const same = choices.find(
                      (b) => b.coin === coin && b.level === p.draft.level,
                    );
                    p.setDraft(
                      same ?? choices.find((b) => b.coin === coin) ?? p.draft,
                    );
                  }}
                />
                <span>×</span>
                <Wheel
                  label={t("ระดับเดิมพัน", "Level")}
                  values={choices
                    .filter((b) => b.coin === p.draft.coin)
                    .map((b) => b.level)
                    .sort((a, b) => a - b)}
                  value={p.draft.level}
                  disabled={locked}
                  onSelect={(level) => p.setDraft({ ...p.draft, level })}
                />
                <span>×</span>
                <b>20</b>
                <span>=</span>
                <Wheel
                  label={t("จำนวนเดิมพัน", "Total stake")}
                  values={totals}
                  value={amount(p.draft)}
                  disabled={locked}
                  format={money}
                  onSelect={(n) => p.setDraft(betForTotal(n, p.draft, choices))}
                />
              </div>
              <output className="sr-only" data-aztec-draft>
                {money(amount(p.draft))}
              </output>
              <p className="aztec-dialog-note">
                {p.real
                  ? t(
                      `ใช้พอยต์จริงเต็มจำนวน · สูงสุด ${p.maxStake} พอยต์`,
                      `Real whole points · maximum ${p.maxStake}`,
                    )
                  : t(
                      "ใช้เครดิตทดลอง · ยังไม่เปลี่ยนเดิมพันจนกดยืนยัน",
                      "Demo credits · changes apply only after CONFIRM",
                    )}
              </p>
            </>
          )}
          {p.modal === "auto" && (
            <div className="aztec-auto-options">
              <p>{t("จำนวนรอบหมุนอัตโนมัติ", "Number of automatic spins")}</p>
              <div>
                {[10, 30, 50, 80, 1000].map((n) => (
                  <button
                    type="button"
                    aria-pressed={count === n}
                    disabled={p.autoRemaining > 0}
                    key={n}
                    onClick={() => setCount(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="aztec-dialog-note">
                {p.real
                  ? t(
                      "บัญชีจริงยังไม่เปิดหมุนอัตโนมัติ โปรดกดหมุนทีละรอบ",
                      "Automatic spins are unavailable for site-wallet play. Use manual spins.",
                    )
                  : t(
                      "เฉพาะเครดิตทดลอง · หยุดได้ทุกเมื่อ โดยรอบที่เริ่มแล้วจะแสดงผลจนจบ · หยุดเมื่อซ่อนหน้า หรือเครดิตไม่พอ",
                      "Demo only. Stop cancels queued spins, not the current result. Stops when hidden or credits are insufficient.",
                    )}
              </p>
            </div>
          )}
          {p.modal === "rules" && (
            <div className="aztec-readable">
              <h3>
                {t(
                  "ขุมทรัพย์แห่งแอซเท็ค · ระบบอิสระ",
                  "Treasures of Aztec · independent implementation",
                )}
              </h3>
              <ul>
                <li>
                  {t(
                    "วงล้อหลัก 6 คอลัมน์ สูงคอลัมน์ละ 5 หน่วย และแถวบนวงล้อ 2–5 อีก 4 ช่อง ชิ้นขนาด 1–3 หน่วยนับเป็นสัญลักษณ์เดียว สูงสุด 32,400 วิธี",
                    "6 main reels, each 5 units high, with four extra cells on reels 2–5. Each 1–3-unit tile counts once; up to 32,400 ways.",
                  )}
                </li>
                <li>
                  {t(
                    "เดิมพันรวม = ขนาดเดิมพัน × ระดับ × 20 ปุ่มยืนยันเท่านั้นที่เปลี่ยนเดิมพัน ปุ่ม + / − เลื่อนไปยอดถัดไป",
                    "Total stake = coin size × level × 20. Only CONFIRM applies a draft bet; + / − step through totals.",
                  )}
                </li>
                <li>
                  {t(
                    "สัญลักษณ์ตรงกันอย่างน้อย 3 วงล้อติดกันจากซ้าย รวมช่องด้านบน จ่ายชุดที่ยาวที่สุดของแต่ละชนิด แล้วรวมรางวัลหลายชนิด",
                    "Match on 3+ consecutive reels from the left, including top cells. The longest run of each symbol pays; simultaneous wins add together.",
                  )}
                </li>
              </ul>
              <h3>{t("WILD และกรอบทอง", "WILD and gold frames")}</h3>
              <div className="aztec-rule-art">
                {art("gold")}
                <b>→</b>
                {art("wild")}
              </div>
              <p>
                {t(
                  "WILD อยู่เฉพาะวงล้อ 2–5 แทนสัญลักษณ์ทั่วไป ไม่แทน SCATTER ชิ้นกรอบทองที่ชนะเปลี่ยนเป็น WILD ขนาดเดิม ส่วนชิ้นชนะอื่นถูกลบและเติมใหม่ กรอบเงินในรุ่นนี้เป็นการตกแต่ง ไม่ได้สุ่มเปลี่ยนชนิดเป็นกรอบทองแบบเกมต้นทาง",
                  "WILD appears only on reels 2–5 and substitutes for regular symbols, not SCATTER. Winning gold frames become same-size WILDs; other winning tiles disappear and refill. Silver borders in this version are decorative, not an extra randomized promotion stage.",
                )}
              </p>
              <h3>{t("ตัวคูณและฟรีสปิน", "Multipliers and free spins")}</h3>
              <p>
                {t(
                  `ตัวคูณการร่วง ×1 / ×2 / ×3 / ×5 รีเซ็ตทุกสปิน ประเมินสูงสุด ${MAX_EVALUATIONS} กระดาน กระดานสุดท้ายจ่ายแต่ไม่ร่วงต่อ`,
                  `Cascade multipliers ×1 / ×2 / ×3 / ×5 reset each spin. Up to ${MAX_EVALUATIONS} evaluated boards; the last pays without another tumble.`,
                )}
              </p>
              <div className="aztec-rule-art">
                {art("scatter")}
                <b>4+ → 10 FS</b>
              </div>
              <p>
                {t(
                  "SCATTER 4 ชิ้นพร้อมกันในสปินหลักให้ 10 ฟรีสปิน เพิ่มชิ้นละ 2 เมื่อเกิน 4 สูงสุด 20 ฟรีสปิน ตัวคูณ ×2 / ×4 / ×6 / ×10 ไม่มีรีทริกเกอร์",
                  "4 simultaneous base-spin SCATTERS award 10 free spins, +2 per extra Scatter up to 20. Free spins use ×2 / ×4 / ×6 / ×10, with no retriggers.",
                )}
              </p>
              <h3>{t("การจ่ายและการกู้ผล", "Settlement and recovery")}</h3>
              <p>
                {t(
                  `รางวัลรวมรอบและโบนัสไม่เกิน ${CAP.toLocaleString()}× เดิมพัน ทดลองปัดลง 2 ตำแหน่ง บัญชีจริงปัดลงเป็นพอยต์เต็มจำนวน ผลบัญชีจริงและยอดถูกบันทึกก่อนแอนิเมชัน หากเน็ตขาดให้กู้ผลเดิม ไม่สร้างรอบใหม่`,
                  `Total round plus bonus is capped at ${CAP.toLocaleString()}×. Demo rewards floor to 2 decimals; wallet rewards floor to whole points. Server outcomes and balance commit before animation. Retry the same pending round after a lost response.`,
                )}
              </p>
              <p className="aztec-dialog-note">
                {t(
                  "ไม่ใช่เกมทางการของ PG SOFT ไม่อ้างว่าใช้สูตร โอกาสจ่าย หรือ RNG/RTP ที่รับรองของผู้ให้บริการ",
                  "Not an official PG SOFT game. No claim of provider math, odds, or certified RNG/RTP.",
                )}
              </p>
            </div>
          )}
          {p.modal === "paytable" && (
            <>
              <p className="aztec-panel-intro">
                {t("ค่าการจ่ายรางวัลของสัญลักษณ์", "Symbol payouts")}
              </p>
              <div className="aztec-special-pay">
                <div>
                  {art("scatter")}
                  <span>
                    SCATTER
                    <small>{t("4+ ชิ้นให้ฟรีสปิน", "4+ awards free spins")}</small>
                  </span>
                </div>
                <div>
                  {art("wild")}
                  <span>
                    WILD
                    <small>
                      {t("แทนสัญลักษณ์ทั่วไป", "Regular-symbol substitute")}
                    </small>
                  </span>
                </div>
              </div>
              <div className="aztec-paycards">
                {PAYING.map((s) => (
                  <div className="aztec-paycard" key={s}>
                    {art(s)}
                    <div>
                      <strong>{NAMES[s][th ? 0 : 1]}</strong>
                      {[6, 5, 4, 3].map((reels) => (
                        <span key={reels}>
                          <b>{reels}</b>
                          <em>
                            ×
                            {Number(
                              ((TABLE[s][reels - 3] * p.scale) / 100).toFixed(
                                8,
                              ),
                            )}
                          </em>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="aztec-dialog-note">
                {t(
                  `ตัวเลข × เดิมพันรวมต่อวิธี แล้ว × ตัวคูณการร่วง · สเกลตาราง ${p.scale}% (ไม่ใช่ RTP) · กติกา v${p.revision ?? "demo"} · นี่คือตารางของระบบเรา ไม่ใช่ตารางทางการของ PG`,
                  `Values × total stake per way × cascade multiplier. Paytable scale ${p.scale}% (NOT RTP), rules v${p.revision ?? "demo"}. This is our evaluator's table, not PG's official table.`,
                )}
              </p>
            </>
          )}
          {p.modal === "history" && (
            <>
              <div
                className="aztec-history-tabs"
                role="tablist"
                aria-label={t("ช่วงประวัติ", "History range")}
              >
                {(
                  [
                    ["today", t("วันนี้", "Today")],
                    ["week", t("7 วันที่ผ่านมา", "Last 7 days")],
                    ["custom", t("กำหนดเอง", "Custom")],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={range === id}
                    key={id}
                    onClick={() => setRange(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {range === "custom" && (
                <div className="aztec-date-range">
                  <label>
                    {t("จากวันที่", "From")}
                    <input
                      type="date"
                      aria-label={t("จากวันที่", "From date")}
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    {t("ถึงวันที่", "To")}
                    <input
                      type="date"
                      aria-label={t("ถึงวันที่", "To date")}
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                    />
                  </label>
                </div>
              )}
              {!history.valid && (
                <p role="alert">
                  {t("กรุณาเลือกช่วงวันที่ให้ถูกต้อง", "Choose a valid date range")}
                </p>
              )}
              <p className="aztec-dialog-note">
                {p.real
                  ? t(
                      "30 รอบกระเป๋าเว็บล่าสุดที่โหลดจากเซิร์ฟเวอร์",
                      "Latest 30 wallet rounds loaded from the server",
                    )
                  : t(
                      "30 รอบล่าสุดในเบราว์เซอร์นี้ · เครดิตทดลองเท่านั้น",
                      "Latest 30 rounds in this browser · demo credits only",
                    )}
              </p>
              <div className="aztec-history-table">
                <div className="aztec-history-heading">
                  <span>{t("เวลา (GMT+7)", "Time (GMT+7)")}</span>
                  <span>{t("ธุรกรรม", "Round")}</span>
                  <span>{t("เดิมพัน", "Stake")}</span>
                  <span>{t("กำไร", "Net profit")}</span>
                </div>
                {history.rows.length === 0 ? (
                  <p className="aztec-history-empty">
                    {t("ไม่มีรายการในช่วงนี้", "No rounds in this range")}
                  </p>
                ) : (
                  history.rows.map((r) => (
                    <div className="aztec-history-row" key={r.id}>
                      <time dateTime={r.at}>
                        {new Date(r.at).toLocaleTimeString(
                          th ? "th-TH" : "en-GB",
                          {
                            timeZone: "Asia/Bangkok",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          },
                        )}
                        <small>{bangkokDay(r.at)}</small>
                      </time>
                      <span>
                        {r.preview ? t("ชมโบนัส", "Preview") : r.id.slice(-6)}
                        <small>
                          {t("จ่าย", "Paid")} {money(r.payout)}
                        </small>
                      </span>
                      <span>{money(r.cost)}</span>
                      <strong
                        className={r.payout >= r.cost ? "positive" : "negative"}
                      >
                        {r.payout - r.cost > 0 ? "+" : ""}
                        {money(r.payout - r.cost)}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
          {p.modal === "bonus" && (
            <div className="aztec-bonus-preview">
              {art("scatter")}
              <h3>10 FREE SPINS</h3>
              <p>
                {t(
                  "ชมโบนัสด้วยเครดิตฟรี แยกบันทึกจากรอบปกติ ไม่แสดงถึงโอกาสเกิดโบนัสจริง",
                  "Free demo preview, recorded separately. Does not represent natural bonus frequency.",
                )}
              </p>
              <button
                type="button"
                disabled={locked || p.real}
                onClick={p.onBonus}
              >
                {t("เริ่มชมโบนัส", "START BONUS PREVIEW")}
              </button>
            </div>
          )}
        </div>
        {p.modal === "bet" && (
          <div className="aztec-bet-actions">
            <button
              type="button"
              disabled={
                locked ||
                !choices.length ||
                amount(p.draft) === amount(choices.at(-1)!)
              }
              onClick={() => {
                const b = choices.at(-1);
                if (b) p.setDraft(b);
              }}
            >
              {t("เดิมพันสูงสุด", "MAX BET")}
            </button>
            <button
              type="button"
              disabled={locked || !validBet}
              onClick={p.onConfirmBet}
            >
              {t("ยืนยัน", "CONFIRM")}
            </button>
          </div>
        )}
        {p.modal === "auto" && (
          <div className="aztec-auto-action">
            <button
              type="button"
              disabled={p.real || p.busy || p.pending}
              onClick={() =>
                p.autoRemaining ? p.onStopAuto() : p.onAuto(count)
              }
            >
              {p.autoRemaining
                ? t(
                    `หยุด · เหลือ ${p.autoRemaining}`,
                    `STOP · ${p.autoRemaining} LEFT`,
                  )
                : t("เริ่ม", "START")}
            </button>
          </div>
        )}
        {p.modal === "bet" || p.modal === "auto" ? (
          hud
        ) : (
          <>
            {p.modal === "history" && (
              <div className="aztec-history-totals">
                <span>
                  {t(
                    `บันทึกรวม ${history.rows.length} รายการ`,
                    `${history.rows.length} rounds`,
                  )}
                </span>
                <b>{money(history.cost)}</b>
                <b>{money(history.profit)}</b>
              </div>
            )}
            <nav
              className="aztec-dialog-tabs"
              aria-label={t("เมนูเกม", "Game menu tabs")}
            >
              <button type="button" aria-pressed={p.sound} onClick={p.onSound}>
                {p.sound ? <Volume2 /> : <VolumeX />}
                <span>{t("เสียง", "Sound")}</span>
              </button>
              {(
                [
                  {
                    id: "paytable",
                    icon: ChartNoAxesCombined,
                    label: t("ตารางจ่าย", "Paytable"),
                  },
                  { id: "rules", icon: Info, label: t("กฎ", "Rules") },
                  {
                    id: "history",
                    icon: History,
                    label: t("ประวัติ", "History"),
                  },
                ] as const
              ).map((tab) => (
                <button
                  type="button"
                  className={p.modal === tab.id ? "selected" : ""}
                  aria-pressed={p.modal === tab.id}
                  key={tab.id}
                  onClick={() => p.setModal(tab.id)}
                >
                  <tab.icon />
                  <span>{tab.label}</span>
                </button>
              ))}
              <button type="button" onClick={(e) => askExit(e.currentTarget)}>
                <LogOut />
                <span>{t("ออก", "Exit")}</span>
              </button>
            </nav>
          </>
        )}
      </div>
      {exit && (
        <div className="aztec-exit-backdrop">
          <section
            className="aztec-exit-confirm"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="aztec-exit-title"
            aria-describedby="aztec-exit-detail"
          >
            <h3 id="aztec-exit-title">{t("ออกจากเกม", "Exit game")}</h3>
            <p id="aztec-exit-detail">
              {p.busy || p.pending
                ? t(
                    "รอบที่เริ่มแล้วจะไม่ถูกยกเลิก หากผลยังไม่ชัดเจน กลับเข้ามากู้ผลเดิมได้ ต้องการออกหรือไม่?",
                    "An initiated round is not cancelled. Return to recover a pending result. Leave now?",
                  )
                : t(
                    "คุณแน่ใจหรือไม่ว่าต้องการออก?",
                    "Are you sure you want to leave?",
                  )}
            </p>
            <div>
              <button ref={cancel} type="button" onClick={dismissExit}>
                {t("ยกเลิก", "Cancel")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setExit(false);
                  p.setModal(null);
                  p.onExit();
                }}
              >
                {t("ออก", "Leave")}
              </button>
            </div>
          </section>
        </div>
      )}
    </dialog>
  );
}
