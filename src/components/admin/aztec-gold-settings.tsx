"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { FEATURES } from "@/lib/slot/features";
import { SYMBOLS, type Config } from "@/lib/slot/types";
import {
  parseOperator,
  validateSettings,
  type OperatorConfig,
  type SlotTuning,
} from "@/lib/slot/operator-config";

const input =
  "mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-black/25 px-3 py-2 text-sm";
type Audit = {
  id: number;
  actor_id: string;
  created_at: string;
  after_config: { revision: number };
};
export function AztecGoldSettings() {
  const { lang } = useI18n(),
    th = lang === "th";
  const [config, setConfig] = useState<OperatorConfig | null>(null),
    [audit, setAudit] = useState<Audit[]>([]);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [auditError, setAuditError] = useState(false);
  const text = (a: string, b: string) => (th ? a : b);
  async function load() {
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase
        .from("tcg_aztec_gold_config")
        .select("revision,enabled,settings")
        .eq("id", true)
        .single();
      if (error)
        throw Error(
          text(
            "โหลดไม่ได้ กรุณาติดตั้ง migration และตรวจสิทธิ์ฐานข้อมูล",
            "Configuration unavailable: install the migration and check permissions",
          ),
        );
      setConfig(parseOperator(data));
      const history = await supabase
        .from("tcg_aztec_gold_config_audit")
        .select("id,actor_id,created_at,after_config")
        .order("created_at", { ascending: false })
        .limit(10);
      setAuditError(!!history.error);
      setAudit(history.data ?? []);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Load failed");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  function edit(change: (draft: OperatorConfig) => void) {
    setConfig((old) => {
      if (!old) return old;
      const next = structuredClone(old);
      change(next);
      return next;
    });
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setBusy(true);
    setMessage("");
    try {
      const settings = validateSettings(config.settings);
      const { data, error } = await supabase.rpc(
        "tcg_admin_aztec_gold_config",
        {
          p_revision: config.revision,
          p_enabled: config.enabled,
          p_settings: settings,
        },
      );
      if (error) throw Error(error.message);
      const saved = parseOperator(data);
      setConfig(saved);
      setMessage(
        text(
          `บันทึก revision ${saved.revision} แล้ว · การอนุมัติคณิตศาสตร์เดิมไม่ครอบคลุม revision ใหม่นี้`,
          `Saved revision ${saved.revision}. Previous math approval does not cover this revision.`,
        ),
      );
      const history = await supabase
        .from("tcg_aztec_gold_config_audit")
        .select("id,actor_id,created_at,after_config")
        .order("created_at", { ascending: false })
        .limit(10);
      setAuditError(!!history.error);
      setAudit(history.data ?? []);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }
  const tuningSpecs: [keyof SlotTuning, string, string, number, number][] = [
    [
      "maxWin",
      "เพดานรางวัล (เท่าของเดิมพัน)",
      "Sequence win cap (× bet)",
      1,
      25000,
    ],
    [
      "cascadeDepth",
      "จำนวนประเมินสูงสุดต่อ Tumble",
      "Maximum tumble evaluations",
      1,
      6,
    ],
    ["featureBuy", "ราคาซื้อฟรีสปิน (เท่า)", "Free-spin buy price (×)", 1, 200],
    [
      "bonusBuy",
      "ราคาซื้อ Hold & Win (เท่า)",
      "Hold & Win buy price (×)",
      1,
      200,
    ],
    ["superBuy", "ราคาซื้อ Super (เท่า)", "Super buy price (×)", 1, 200],
    ["antePercent", "ค่า Ante เพิ่ม (%)", "Ante surcharge (%)", 0, 100],
    [
      "doubleChancePercent",
      "ค่า Double Chance เพิ่ม (%)",
      "Double Chance surcharge (%)",
      0,
      100,
    ],
    ["freeSpins", "ฟรีสปินเริ่มต้น", "Initial free spins", 1, 50],
    ["superSpins", "Super spins เริ่มต้น", "Initial super spins", 1, 50],
    ["maxFreeSpins", "เพดานฟรีสปินทั้งชุด", "Lifetime free-spin limit", 1, 50],
  ];
  return (
    <form
      onSubmit={save}
      className="mt-5 min-w-0 space-y-5"
      aria-label="Aztec Gold settings"
    >
      <div className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-4 text-sm leading-6 text-amber-100">
        {text(
          "เป็นพอยต์จำนวนเต็มในกระเป๋าเว็บ ไม่ใช่เครดิต Demo การเปิดสวิตช์อย่างเดียวจะยังไม่เปิดใช้พอยต์จริง ต้องผ่านการทดสอบและอนุมัติ revision นี้บนเซิร์ฟเวอร์ก่อน ทุกครั้งที่บันทึกจะสร้าง revision และประวัติผู้แก้ไขใหม่",
          "Site-wallet POINTS are integral and separate from demo credits. The switch alone cannot enable points play: this exact revision must pass testing and server release approval. Every save creates a revision and an audit entry.",
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span>
          {config
            ? `Revision ${config.revision}`
            : text("ยังไม่ได้โหลด", "Not loaded")}
        </span>
        <button
          type="button"
          className="rounded-lg border border-white/20 px-4 py-2"
          disabled={busy}
          onClick={() => void load()}
        >
          {text("โหลดใหม่ / ยกเลิกการแก้ไข", "Reload / discard changes")}
        </button>
      </div>
      {message && (
        <p
          role="status"
          className="break-words rounded-lg border border-white/20 p-3 text-sm"
        >
          {message}
        </p>
      )}
      {config && (
        <fieldset
          disabled={busy}
          className="min-w-0 space-y-5 disabled:opacity-60"
        >
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) =>
                edit((c) => {
                  c.enabled = e.target.checked;
                })
              }
            />
            {text(
              "อนุญาตโหมดพอยต์จริง (ยังต้องผ่าน release gate)",
              "Allow site-wallet play (release gates still required)",
            )}
          </label>
          <section className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["minBet", "เดิมพันต่ำสุด", "Minimum bet", 1, 1000],
                ["maxBet", "เดิมพันสูงสุด", "Maximum bet", 1, 1000],
                ["betStep", "ช่วงเพิ่มเดิมพัน", "Bet step", 1, 1000],
                [
                  "dailyLimit",
                  "จำนวนเดิมพันที่มีค่าใช้จ่ายสูงสุดต่อคน/วัน UTC",
                  "Charged actions per player / UTC day",
                  1,
                  10000,
                ],
              ] as const
            ).map(([key, a, b, min, max]) => (
              <label key={key} className="text-sm">
                {text(a, b)}
                <input
                  required
                  className={input}
                  type="number"
                  min={min}
                  max={max}
                  step={1}
                  value={config.settings[key]}
                  onChange={(e) =>
                    edit((c) => {
                      c.settings[key] = e.target.valueAsNumber;
                    })
                  }
                />
              </label>
            ))}
            <label className="text-sm">
              {text("รูปแบบจ่าย", "Payout mode")}
              <select
                className={input}
                value={config.settings.rules.mode}
                onChange={(e) =>
                  edit((c) => {
                    c.settings.rules.mode = e.target.value as Config["mode"];
                  })
                }
              >
                {[
                  "lines",
                  "cluster",
                  "megaways",
                  "anywhere",
                  "multiway",
                  "dual",
                ].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {text("รุ่นโมเดล", "Model variant")}
              <select
                className={input}
                value={config.settings.rules.variant}
                onChange={(e) =>
                  edit((c) => {
                    c.settings.rules.variant = e.target
                      .value as Config["variant"];
                  })
                }
              >
                <option>STANDARD</option>
                <option>BONUS_BUY</option>
              </select>
            </label>
            <label className="text-sm">
              {text("ความผันผวน", "Volatility")}
              <select
                className={input}
                value={config.settings.rules.volatility}
                onChange={(e) =>
                  edit((c) => {
                    c.settings.rules.volatility = e.target
                      .value as Config["volatility"];
                  })
                }
              >
                {["low", "medium", "high"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              {text(
                "แนวโน้มการออกสัญลักษณ์ 5–45 (ไม่ใช่อัตราชนะรับประกัน)",
                "Hit propensity 5–45 (not a guaranteed hit rate)",
              )}
              <input
                className={input}
                required
                type="number"
                min={5}
                max={45}
                step={1}
                value={config.settings.rules.hitFrequency}
                onChange={(e) =>
                  edit((c) => {
                    c.settings.rules.hitFrequency = e.target.valueAsNumber;
                  })
                }
              />
            </label>
          </section>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={config.settings.rules.ante}
              onChange={(e) =>
                edit((c) => {
                  c.settings.rules.ante = e.target.checked;
                })
              }
            />
            {text("เปิด Ante เป็นค่าเริ่มต้น", "Ante on by default")}
          </label>
          <details className="rounded-xl border border-white/15 p-4">
            <summary className="cursor-pointer font-bold">
              {text("ฟีเจอร์ 70 ระบบ", "70 feature switches")}
            </summary>
            <p className="my-3 text-sm text-amber-200">
              {text(
                "ทุกชุดผสมเปลี่ยน RTP ต้องทดสอบใหม่ โหมดทางเลือกเลือกด้านบน ส่วนการบังคับผล showcase ใช้ได้เฉพาะ Demo · Jackpot #24/#64 ยังใช้พอยต์จริงไม่ได้จนกว่าจะมีพูลถาวร",
                "Each combination changes RTP and needs new testing. Select alternative payout modes above. Forced showcases remain demo-only. Progressive / Network jackpots (#24/#64) are demo-only and block points release until a durable pool exists.",
              )}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {FEATURES.map((f) => (
                <label
                  key={f.id}
                  className="flex min-h-11 items-start gap-2 text-xs"
                >
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={config.settings.rules.enabled.includes(f.id)}
                    onChange={(e) =>
                      edit((c) => {
                        c.settings.rules.enabled = e.target.checked
                          ? [...c.settings.rules.enabled, f.id]
                          : c.settings.rules.enabled.filter((n) => n !== f.id);
                      })
                    }
                  />
                  <span>
                    #{f.id} {f.name}
                    <small className="block text-white/50">
                      {f.description}
                    </small>
                  </span>
                </label>
              ))}
            </div>
          </details>
          <details className="rounded-xl border border-white/15 p-4">
            <summary className="cursor-pointer font-bold">
              {text(
                "คณิตศาสตร์ / โบนัส / เพดานจ่าย",
                "Math / bonuses / payout limits",
              )}
            </summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {tuningSpecs.map(([key, a, b, min, max]) => (
                <label className="text-sm" key={key}>
                  {text(a, b)}
                  <input
                    className={input}
                    required
                    type="number"
                    step={1}
                    min={min}
                    max={max}
                    value={config.settings.rules.tuning[key] as number}
                    onChange={(e) =>
                      edit((c) => {
                        (
                          c.settings.rules.tuning as unknown as Record<
                            string,
                            unknown
                          >
                        )[key] = e.target.valueAsNumber;
                      })
                    }
                  />
                </label>
              ))}
              {(["STANDARD", "BONUS_BUY"] as const).map((variant) => (
                <label key={variant} className="text-sm">
                  {variant}{" "}
                  {text(
                    "สเกลจ่ายเส้น (ไม่ใช่ RTP)",
                    "line-pay scale (not RTP)",
                  )}
                  <input
                    className={input}
                    required
                    type="number"
                    min={0.001}
                    max={5}
                    step="any"
                    value={config.settings.rules.tuning.scale[variant]}
                    onChange={(e) =>
                      edit((c) => {
                        c.settings.rules.tuning.scale[variant] =
                          e.target.valueAsNumber;
                      })
                    }
                  />
                </label>
              ))}
              {[3, 4, 5].map((n, i) => (
                <label key={n} className="text-sm">
                  {n} Sun scatter ×
                  <input
                    className={input}
                    type="number"
                    required
                    min={0}
                    max={100}
                    step="any"
                    value={config.settings.rules.tuning.scatterPays[i]}
                    onChange={(e) =>
                      edit((c) => {
                        c.settings.rules.tuning.scatterPays[i] =
                          e.target.valueAsNumber;
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </details>
          <details className="rounded-xl border border-white/15 p-4">
            <summary className="cursor-pointer font-bold">
              {text(
                "น้ำหนักสัญลักษณ์และตารางจ่าย 3/4/5 ตัว",
                "Symbol weights and 3/4/5-symbol paytable",
              )}
            </summary>
            <p className="my-3 text-sm text-white/50">
              {text(
                "น้ำหนักเป็นฐาน High และจะปรับตามความผันผวน/Hit propensity/Ante ตารางจ่ายเส้นคิดจากเดิมพัน ÷ 20 แล้วคูณสเกลของ variant",
                "Weights are the High-volatility base, adjusted by volatility/hit propensity/Ante. Line pays use total bet ÷ 20, then the variant scale.",
              )}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr>
                    <th>Symbol</th>
                    <th>Weight</th>
                    <th>3 ×</th>
                    <th>4 ×</th>
                    <th>5 ×</th>
                  </tr>
                </thead>
                <tbody>
                  {SYMBOLS.map((symbol, i) => (
                    <tr key={symbol}>
                      <th className="pr-2">{symbol}</th>
                      <td>
                        <input
                          aria-label={`${symbol} weight`}
                          className={`${input} min-w-20`}
                          required
                          type="number"
                          min={1}
                          max={100}
                          step={1}
                          value={config.settings.rules.tuning.weights[i]}
                          onChange={(e) =>
                            edit((c) => {
                              c.settings.rules.tuning.weights[i] =
                                e.target.valueAsNumber;
                            })
                          }
                        />
                      </td>
                      {[0, 1, 2].map((n) => (
                        <td key={n}>
                          <input
                            aria-label={`${symbol} ${n + 3} pay`}
                            className={`${input} min-w-20`}
                            required
                            type="number"
                            min={0}
                            max={5000}
                            step="any"
                            disabled={["Sun", "Coin"].includes(symbol)}
                            value={
                              config.settings.rules.tuning.paytable[symbol][n]
                            }
                            onChange={(e) =>
                              edit((c) => {
                                c.settings.rules.tuning.paytable[symbol][n] =
                                  e.target.valueAsNumber;
                              })
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <button
            type="submit"
            className="min-h-11 rounded-xl bg-amber-300 px-5 py-3 font-bold text-black"
          >
            {busy
              ? text("กำลังบันทึก…", "Saving…")
              : text("บันทึกการตั้งค่า Aztec Gold", "Save Aztec Gold settings")}
          </button>
        </fieldset>
      )}
      <section className="rounded-xl border border-white/15 p-4">
        <h2 className="font-bold">
          {text("ประวัติการแก้ไขล่าสุด", "Recent configuration audit")}
        </h2>
        {auditError ? (
          <p role="alert">
            {text("โหลดประวัติไม่สำเร็จ", "Could not load audit history")}
          </p>
        ) : audit.length ? (
          <ul className="mt-2 space-y-2 text-xs text-white/60">
            {audit.map((a) => (
              <li className="break-words" key={a.id}>
                r{a.after_config.revision} · {a.created_at} · {a.actor_id}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-white/50">
            {text("ยังไม่มีการแก้ไข", "No changes recorded")}
          </p>
        )}
      </section>
    </form>
  );
}
