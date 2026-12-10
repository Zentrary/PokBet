"use client";

import { useCallback, useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { setSlotsVisibleCache, SLOTS_PUBLIC_KEY } from "@/lib/slot-visibility";

/**
 * Admin → Games: one switch for the whole slot shelf.
 *
 * "Hidden" removes the slots from the public lobby and closes their routes, but keeps every game,
 * its art and its math in the build — so reopening the shelf later is this same switch, not a
 * re-release. Card games, points games and loot boxes are not affected.
 */
export function SlotShelfPanel() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [visible, setVisible] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("tcg_settings")
      .select("value")
      .eq("key", SLOTS_PUBLIC_KEY)
      .maybeSingle();
    if (error) {
      setVisible(false);
      setMessage(th ? "อ่านค่าปัจจุบันไม่สำเร็จ (ค่าเริ่มต้นคือซ่อนไว้)" : "Could not read the current value (hidden by default).");
      return;
    }
    const raw = data?.value as unknown;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw ?? "");
    setVisible(/^(1|true|on|yes)$/i.test(String(text).replace(/^"|"$/g, "")));
  }, [th]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save = async (next: boolean) => {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("tcg_admin_upsert_settings", {
      // JSON string, matching `tcg_game_enabled`'s `#>> '{}'` unwrapping.
      p_settings: { [SLOTS_PUBLIC_KEY]: next ? "1" : "0" },
    });
    setBusy(false);
    if (error) {
      setMessage(th ? `บันทึกไม่สำเร็จ: ${error.message}` : `Save failed: ${error.message}`);
      return;
    }
    setVisible(next);
    setSlotsVisibleCache(next);
    setMessage(
      next
        ? th
          ? "เปิดสล็อตบนหน้าเว็บแล้ว ผู้เล่นเห็นและเข้าเล่นได้ทันที"
          : "Slots are live on the site again."
        : th
          ? "ซ่อนสล็อตทั้งหมวดแล้ว — เกมยังอยู่ในระบบและเปิดกลับได้ทุกเมื่อ"
          : "The whole slot shelf is hidden. The games stay in the build and can be reopened anytime.",
    );
  };

  const on = visible === true;
  const pending = visible === null || busy;

  return (
    <section className="rounded-xl border border-[#33ff88]/20 bg-[#33ff88]/[0.05] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-white">
            {on ? <Eye className="h-4 w-4 text-[#33ff88]" /> : <EyeOff className="h-4 w-4 text-white/50" />}
            {th ? "สล็อตทั้งหมวด (แสดง/ซ่อนบนหน้าเว็บ)" : "Slot shelf (show / hide on the site)"}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-white/55">
            {th
              ? "สวิตช์เดียวคุมสล็อตทุกเกม ทั้งการ์ดเกมในล็อบบี้และลิงก์ตรง ปิดไว้ = ผู้เล่นมองไม่เห็นและเข้าเล่นไม่ได้ แต่เกมยังอยู่ในระบบครบทุกไฟล์ เปิดกลับได้ทันทีเมื่อพร้อม"
              : "One switch for every slot — lobby tiles and direct URLs. Hidden means players cannot see or open them, while the games stay in the codebase and reopen instantly."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={th ? "แสดงสล็อตบนหน้าเว็บ" : "Show slots on the site"}
          onClick={() => void save(!on)}
          disabled={pending}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
            on ? "bg-[#33ff88] text-[#0a1a12] hover:bg-[#34f089]" : "border border-white/15 bg-white/5 text-white/70 hover:bg-white/10"
          }`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : on ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {on ? (th ? "แสดงอยู่" : "Visible") : th ? "ซ่อนอยู่" : "Hidden"}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
        <span className={`rounded-full px-2.5 py-1 font-bold ${on ? "bg-emerald-500/15 text-emerald-200" : "bg-white/10 text-white/55"}`}>
          {on ? (th ? "ผู้เล่นเห็นสล็อต" : "Players see the slots") : th ? "ผู้เล่นไม่เห็นสล็อต" : "Players do not see the slots"}
        </span>
        <span className="rounded-full bg-white/5 px-2.5 py-1 text-white/40">
          {th ? "ไม่ลบเกม · เปิดกลับได้ทุกเมื่อ" : "Nothing deleted · reopen anytime"}
        </span>
        {message && <span className="text-white/45">{message}</span>}
      </div>
    </section>
  );
}
