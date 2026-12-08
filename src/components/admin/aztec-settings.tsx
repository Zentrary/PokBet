"use client";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { parseSolaraConfig } from "@/lib/solara-wallet";
import type { SlotConfig } from "@/lib/use-slot-wallet";
import { parseWalletConfig } from "@/lib/aztec-wallet";
export function AztecSettings({
  game = "aztec",
}: {
  game?: "aztec" | "solara";
}) {
  type Config = SlotConfig & { gold_chance?: number; wild_weight?: number };
  const parseConfig = game === "aztec" ? parseWalletConfig : parseSolaraConfig;
  const { lang } = useI18n();
  const th = lang === "th";
  const [config, setConfig] = useState<Config | null>(null);
  const [audit, setAudit] = useState<
    { created_at: string; actor_id: string; after_config: Config }[]
  >([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function load() {
    const r = await supabase
      .from(`tcg_${game}_config`)
      .select("*")
      .eq("id", true)
      .single();
    try {
      if (r.error) throw r.error;
      setConfig(parseConfig(r.data));
    } catch {
      setMessage(
        th
          ? `ยังโหลดการตั้งค่า ${game} ไม่สำเร็จ (${r.error?.code ?? "INVALID_CONFIG"}) กรุณาตรวจ migration และสิทธิ์ฐานข้อมูล แล้วกดโหลดใหม่`
          : `Configuration unavailable (${r.error?.code ?? "INVALID_CONFIG"}). Check database migration and permissions, then retry.`,
      );
    }
    const a = await supabase
      .from(`tcg_${game}_config_audit`)
      .select("created_at,actor_id,after_config")
      .order("created_at", { ascending: false })
      .limit(10);
    setAudit(a.data ?? []);
  }
  useEffect(() => {
    void Promise.resolve().then(load); /* mount only */
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!config)
    return (
      <div className="mt-6 rounded-xl border border-amber-300/30 p-4">
        <p role="status">{message || (th ? "กำลังโหลด…" : "Loading…")}</p>
        <button
          type="button"
          onClick={() => void load()}
          className="mt-3 rounded-lg border border-white/20 px-3 py-2"
        >
          {th ? "โหลดการตั้งค่าใหม่" : "Retry configuration"}
        </button>
      </div>
    );
  const specs = [
    [
      "max_stake",
      th ? "เดิมพันสูงสุด (พอยต์เต็มจำนวน)" : "Maximum stake (whole points)",
      game === "aztec" ? 1 : 10,
      game === "aztec" ? 180 : 500,
      1,
    ],
    [
      "payout_percent",
      th ? "สเกลตารางจ่าย (%) — ไม่ใช่ RTP" : "Paytable scale (%) — NOT RTP",
      50,
      100,
      1,
    ],
    [
      "scatter_weight",
      th
        ? "น้ำหนัก SCATTER (ลด = โบนัสยากขึ้น)"
        : "SCATTER weight (lower = rarer bonus)",
      0.5,
      3,
      0.1,
    ],
    ...(game === "aztec"
      ? [
          [
            "gold_chance",
            th
              ? "โอกาสกรอบทองต่อชิ้น"
              : "Gold-frame probability per eligible tile",
            0.01,
            0.08,
            0.005,
          ] as const,
        ]
      : [
          [
            "wild_weight",
            th
              ? "น้ำหนัก WILD (ลด = จับคู่ยากขึ้น)"
              : "WILD weight (lower = fewer substitutions)",
            0.5,
            3,
            0.1,
          ] as const,
        ]),
  ] as const;
  return (
    <div className="mt-6 space-y-5 rounded-xl border border-white/10 p-5">
      <p className="text-sm text-amber-200">
        {th
          ? "ค่ากลางสำหรับทุกคน มีผลเฉพาะรอบใหม่และบันทึกผู้แก้ไข ไม่ใช่ RTP ที่ผ่านการรับรอง เปิดใช้หลังตรวจสิทธิ์เผยแพร่ ข้อกฎหมาย และทดสอบกระเป๋าจริงครบแล้วเท่านั้น"
          : "Global settings, audited and applied only to new rounds. Not certified RTP. Enable only after rights, legal and live-wallet checks."}
      </p>
      <label className="flex gap-3">
        <input
          type="checkbox"
          checked={config.enabled}
          onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
        />
        {th ? "เปิดเล่นด้วยกระเป๋าเว็บ" : "Enable site-wallet play"}
      </label>
      {specs.map(([key, label, min, max, step]) => (
        <label
          key={key}
          className="flex flex-wrap items-center justify-between gap-3 text-sm"
        >
          <span>{label}</span>
          <input
            className="w-32 rounded bg-white/10 p-2"
            type="number"
            required
            min={min}
            max={max}
            step={step}
            value={config[key]}
            onChange={(e) =>
              setConfig({ ...config, [key]: Number(e.target.value) })
            }
          />
        </label>
      ))}
      <button
        className="rounded bg-amber-400 px-4 py-2 text-black disabled:opacity-50"
        disabled={busy}
        onClick={async () => {
          try {
            parseConfig(config);
          } catch {
            setMessage(
              th ? "ค่าอยู่นอกช่วงที่อนุญาต" : "Values outside allowed ranges",
            );
            return;
          }
          if (
            !window.confirm(
              th
                ? "บันทึกค่ากลางสำหรับรอบใหม่?"
                : "Save global configuration for new rounds?",
            )
          )
            return;
          setBusy(true);
          const { error } = await supabase.rpc(`tcg_admin_${game}_config`, {
            p_revision: config.revision,
            p_enabled: config.enabled,
            p_max_stake: config.max_stake,
            p_payout_percent: config.payout_percent,
            p_scatter_weight: config.scatter_weight,
            ...(game === "aztec"
              ? { p_gold_chance: config.gold_chance }
              : { p_wild_weight: config.wild_weight }),
          });
          setMessage(error ? error.message : th ? "บันทึกแล้ว" : "Saved");
          await load();
          setBusy(false);
        }}
      >
        {busy ? "…" : th ? "บันทึกค่าและประวัติ" : "Save with audit"}
      </button>
      <p role="status">{message}</p>
      <h2>
        {th ? "ประวัติการเปลี่ยนค่าล่าสุด" : "Recent configuration changes"}
      </h2>
      <ul className="space-y-2 text-xs text-white/60">
        {audit.map((a) => (
          <li key={a.created_at}>
            {a.created_at} · {a.actor_id} · v{a.after_config.revision} ·{" "}
            {a.after_config.enabled ? "ON" : "OFF"} ·{" "}
            {a.after_config.payout_percent}% · SCATTER{" "}
            {a.after_config.scatter_weight} ·{" "}
            {game === "aztec" ? "GOLD" : "WILD"}{" "}
            {game === "aztec"
              ? a.after_config.gold_chance
              : a.after_config.wild_weight}
          </li>
        ))}
      </ul>
    </div>
  );
}
