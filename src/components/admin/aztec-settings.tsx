"use client";
import { useEffect, useRef, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useConfirm } from "@/components/confirm";
import { Button, Card } from "@/components/ui";
import { SettingsForm, type SettingField } from "./settings-form";
import { parseSolaraConfig } from "@/lib/solara-wallet";
import type { SlotConfig } from "@/lib/use-slot-wallet";
import { parseWalletConfig } from "@/lib/aztec-wallet";

type Config = SlotConfig & { gold_chance?: number; wild_weight?: number };
type Audit = { created_at: string; actor_id: string; after_config: Config };
export function AztecSettings({
  game = "aztec",
}: {
  game?: "aztec" | "solara";
}) {
  const parseConfig = game === "aztec" ? parseWalletConfig : parseSolaraConfig;
  const { lang } = useI18n();
  const th = lang === "th",
    text = (a: string, b: string) => (th ? a : b);
  const confirm = useConfirm();
  const [config, setConfig] = useState<Config | null>(null);
  const revision = useRef(0);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [message, setMessage] = useState("");
  const [auditError, setAuditError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generation, setGeneration] = useState(0);
  async function loadAudit() {
    try {
      const a = await supabase
        .from(`tcg_${game}_config_audit`)
        .select("created_at,actor_id,after_config")
        .order("created_at", { ascending: false })
        .limit(10);
      setAuditError(!!a.error);
      setAudit(a.data ?? []);
    } catch {
      setAuditError(true);
    }
  }
  async function load() {
    setLoading(true);
    setMessage("");
    try {
      const r = await supabase
        .from(`tcg_${game}_config`)
        .select("*")
        .eq("id", true)
        .single();
      if (r.error) throw new Error(r.error.code ?? r.error.message);
      const next = parseConfig(r.data);
      revision.current = next.revision;
      setConfig(next);
      setGeneration((n) => n + 1);
      await loadAudit();
    } catch (error) {
      setMessage(
        text(
          "โหลดการตั้งค่าไม่สำเร็จ ตรวจ migration และสิทธิ์ฐานข้อมูล",
          "Configuration unavailable. Check migration and database permissions",
        ) + ` (${error instanceof Error ? error.message : "INVALID_CONFIG"})`,
      );
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void Promise.resolve().then(load);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const specs: SettingField[] = [
    {
      key: "enabled",
      label: ["เล่นด้วยกระเป๋าเว็บ", "Site-wallet play"],
      type: "toggle",
      options: [
        { value: "1", label: ["เปิดเกม", "Enabled"] },
        { value: "0", label: ["ปิดเกม", "Disabled"] },
      ],
    },
    {
      key: "max_stake",
      label: ["เดิมพันสูงสุด (พอยต์)", "Maximum stake (points)"],
      type: "number",
      min: game === "aztec" ? 1 : 10,
      max: game === "aztec" ? 180 : 500,
      step: 1,
      hint: [
        game === "aztec"
          ? "1–180 · เดิมพันจริงใช้พอยต์เต็มจำนวน"
          : "10–500 · เดิมพันจริงใช้พอยต์เต็มจำนวน",
        game === "aztec"
          ? "1–180 · whole-point wallet stakes"
          : "10–500 · whole-point wallet stakes",
      ],
    },
    {
      key: "payout_percent",
      label: ["สเกลตารางจ่าย (%)", "Paytable scale (%)"],
      type: "number",
      min: 50,
      max: 100,
      step: 1,
      hint: ["50–100 · ไม่ใช่ค่า RTP", "50–100 · not an RTP setting"],
    },
    {
      key: "scatter_weight",
      label: ["น้ำหนัก SCATTER", "SCATTER weight"],
      type: "number",
      min: 0.5,
      max: 3,
      step: 0.1,
      hint: ["0.5–3 · ลดค่า = โบนัสเกิดยากขึ้น", "0.5–3 · lower = rarer bonus"],
    },
    game === "aztec"
      ? {
          key: "gold_chance",
          label: ["โอกาสกรอบทองต่อชิ้น", "Gold-frame probability"],
          type: "number",
          min: 0.01,
          max: 0.08,
          step: 0.005,
          hint: [
            "0.01–0.08 · เฉพาะชิ้นที่สร้างกรอบทองได้",
            "0.01–0.08 · per eligible tile",
          ],
        }
      : {
          key: "wild_weight",
          label: ["น้ำหนัก WILD", "WILD weight"],
          type: "number",
          min: 0.5,
          max: 3,
          step: 0.1,
          hint: [
            "0.5–3 · ลดค่า = สัญลักษณ์แทนน้อยลง",
            "0.5–3 · lower = fewer substitutions",
          ],
        },
  ];
  if (!config)
    return loading ? (
      <div
        className="mt-4 space-y-3"
        aria-label={text("กำลังโหลดการตั้งค่า", "Loading settings")}
      >
        <span className="shimmer block h-16 rounded-xl" />
        <span className="shimmer block h-64 rounded-[20px]" />
      </div>
    ) : (
      <Card className="mt-4 p-5">
        <p role="status" className="text-sm text-white/60">
          {message}
        </p>
        <Button variant="ghost" className="mt-4" onClick={() => void load()}>
          <RefreshCw className="h-4 w-4" />
          {text("โหลดการตั้งค่าใหม่", "Retry configuration")}
        </Button>
      </Card>
    );
  const values = Object.fromEntries(
    specs.map((f) => [
      f.key,
      f.key === "enabled"
        ? config.enabled
          ? "1"
          : "0"
        : String(config[f.key as keyof Config]),
    ]),
  );
  const parseValues = (v: Record<string, string>): Config =>
    parseConfig({
      ...config,
      ...Object.fromEntries(
        specs.map((f) => [
          f.key,
          f.key === "enabled" ? v.enabled === "1" : Number(v[f.key]),
        ]),
      ),
    });
  return (
    <div data-slot-settings={game}>
      <SettingsForm
        key={generation}
        fields={specs}
        initialValues={values}
        stickySave
        confirmBody={[
          "ใช้ค่ากลางนี้กับรอบใหม่ของทุกคน รอบที่เริ่มไปแล้วไม่เปลี่ยน",
          "Apply these global values to everyone's new rounds. Existing rounds are unchanged.",
        ]}
        validate={(v) => {
          try {
            if (specs.some((f) => v[f.key] === "")) throw new Error();
            parseValues(v);
            return { ok: true };
          } catch {
            return {
              ok: false,
              message: ["ค่าอยู่นอกช่วงที่อนุญาต", "Values outside allowed ranges"],
            };
          }
        }}
        groupSave={async (_changed, v) => {
          const next = parseValues(v);
          const { data, error } = await supabase.rpc(
            `tcg_admin_${game}_config`,
            {
              p_revision: revision.current,
              p_enabled: next.enabled,
              p_max_stake: next.max_stake,
              p_payout_percent: next.payout_percent,
              p_scatter_weight: next.scatter_weight,
              ...(game === "aztec"
                ? { p_gold_chance: next.gold_chance }
                : { p_wild_weight: next.wild_weight }),
            },
          );
          if (error) {
            setMessage(error.message);
            return { error };
          }
          const saved = parseConfig(data);
          revision.current = saved.revision;
          setConfig(saved);
          setMessage(text("บันทึกแล้ว", "Saved"));
          void loadAudit();
          return null;
        }}
        footer={
          <p className="mt-3 text-[12px] text-white/40">
            {text(
              "ค่ากลางสำหรับรอบใหม่เท่านั้น · เปิดกระเป๋าจริงหลังตรวจสิทธิ์ ข้อกฎหมาย และทดสอบครบแล้ว",
              "Global values for new rounds only · enable wallet play only after rights, legal and wallet checks",
            )}
          </p>
        }
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-white/40">
        <span role="status">{message}</span>
        <Button
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={async () => {
            if (
              await confirm({
                title: text("โหลดค่าล่าสุด?", "Reload latest settings?"),
                body: text(
                  "การแก้ไขที่ยังไม่บันทึกจะถูกยกเลิก",
                  "Unsaved changes will be discarded.",
                ),
              })
            )
              await load();
          }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {text("โหลดค่าล่าสุด", "Reload latest")}
        </Button>
      </div>
      <Card className="mt-4 p-5">
        <details>
          <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-white/55">
            <History className="h-4 w-4" />
            {text("ประวัติการเปลี่ยนค่าล่าสุด", "Recent configuration changes")}
            <span className="ml-auto text-white/30">v{config.revision}</span>
          </summary>
          {auditError ? (
            <p className="mt-4 text-xs text-rose-200">
              {text(
                "โหลดประวัติไม่สำเร็จ ลองโหลดค่าล่าสุดอีกครั้ง",
                "Audit history unavailable. Reload to retry.",
              )}
            </p>
          ) : audit.length === 0 ? (
            <p className="mt-4 text-xs text-white/35">
              {text("ยังไม่มีประวัติการเปลี่ยนค่า", "No configuration changes yet")}
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-white/[0.06]">
              {audit.map((a) => (
                <li
                  key={`${a.created_at}-${a.after_config.revision}`}
                  className="py-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <time className="text-white/60">
                      {new Date(a.created_at).toLocaleString(
                        th ? "th-TH" : "en-GB",
                        { timeZone: "Asia/Bangkok" },
                      )}{" "}
                      (GMT+7)
                    </time>
                    <span
                      className={
                        a.after_config.enabled
                          ? "text-emerald-200"
                          : "text-rose-200"
                      }
                    >
                      v{a.after_config.revision} ·{" "}
                      {a.after_config.enabled
                        ? text("เปิดเกม", "Enabled")
                        : text("ปิดเกม", "Disabled")}
                    </span>
                  </div>
                  <p className="mt-1 break-all text-[11px] text-white/30">
                    {a.actor_id}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-white/50">
                    <span>
                      {text("เดิมพันสูงสุด", "Max stake")}{" "}
                      {a.after_config.max_stake}
                    </span>
                    <span>
                      {text("สเกลจ่าย", "Paytable")}{" "}
                      {a.after_config.payout_percent}%
                    </span>
                    <span>SCATTER {a.after_config.scatter_weight}</span>
                    <span>
                      {game === "aztec"
                        ? `GOLD ${a.after_config.gold_chance}`
                        : `WILD ${a.after_config.wild_weight}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </details>
      </Card>
    </div>
  );
}
