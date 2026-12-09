"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { SLOT_REAL_PLAY_KEY } from "@/lib/use-slot-real-play";

/**
 * One switch that closes points-staked ("real account") play across every slot at once.
 *
 * The four slots still carry unresolved issues, so the operator wanted a single lever instead of
 * hunting through four different settings screens — and complained, fairly, that two of those
 * screens did not look like the others at all. This panel is deliberately identical on all four
 * slot pages, so the same switch appears in the same place every time.
 *
 * Closing the gate never hides the games: demo play stays open, and a player who picks the site
 * wallet is told the mode is not ready yet rather than being dropped into a broken round.
 */
export function SlotRealPlayPanel() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from("tcg_settings")
      .select("value")
      .eq("key", SLOT_REAL_PLAY_KEY)
      .maybeSingle();
    if (error) {
      setMessage(th ? "อ่านค่าปัจจุบันไม่สำเร็จ" : "Could not read the current value.");
      setAllowed(false);
      return;
    }
    const raw = data?.value as unknown;
    const text = typeof raw === "string" ? raw : JSON.stringify(raw ?? "");
    setAllowed(/^(1|true|on|yes)$/i.test(String(text).replace(/^"|"$/g, "")));
  }, [th]);

  // Deferred one tick: React 19's lint rules reject a synchronous setState in an effect body,
  // and the read is async anyway, so a microtask keeps the mount path clean.
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const save = async (next: boolean) => {
    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("tcg_admin_upsert_settings", {
      // Stored as a JSON string, matching `tcg_game_enabled`'s `#>> '{}'` unwrapping.
      p_settings: { [SLOT_REAL_PLAY_KEY]: next ? "1" : "0" },
    });
    setBusy(false);
    if (error) {
      setMessage(th ? `บันทึกไม่สำเร็จ: ${error.message}` : `Save failed: ${error.message}`);
      return;
    }
    setAllowed(next);
    setMessage(
      next
        ? th
          ? "เปิดให้เล่นด้วยบัญชีจริงแล้ว"
          : "Real-account play is now open."
        : th
          ? "ปิดบัญชีจริงแล้ว ผู้เล่นใช้ได้แค่โหมดทดลอง"
          : "Real-account play closed. Demo remains available.",
    );
  };

  return (
    <section className="rounded-xl border border-amber-300/25 bg-amber-400/[0.06] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-base font-extrabold text-amber-100">
            {th ? "บัญชีจริงของสล็อต (ทั้งระบบ)" : "Slot real-account play (all slots)"}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-white/60">
            {th
              ? "สวิตช์เดียวคุมทั้งสี่เกมสล็อต ปิดไว้ = ผู้เล่นใช้ได้แค่โหมดทดลอง และจะขึ้นข้อความว่าเกมยังไม่พร้อมเมื่อเลือกบัญชีจริง"
              : "One switch for all four slots. Closed means demo-only play; choosing the site wallet shows a not-ready notice."}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold ${
            allowed === null
              ? "bg-white/10 text-white/60"
              : allowed
                ? "bg-emerald-400/15 text-emerald-200"
                : "bg-rose-400/15 text-rose-200"
          }`}
        >
          {allowed === null
            ? th
              ? "กำลังโหลด…"
              : "Loading…"
            : allowed
              ? th
                ? "เปิดอยู่"
                : "Open"
              : th
                ? "ปิดอยู่"
                : "Closed"}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy || allowed === null || allowed === false}
          onClick={() => void save(false)}
          className="min-h-11 rounded-lg border border-rose-300/40 bg-rose-400/15 px-4 text-sm font-bold text-rose-100 transition hover:bg-rose-400/25 disabled:opacity-40"
        >
          {th ? "ปิดบัญชีจริง (โหมดทดลองเท่านั้น)" : "Close real accounts (demo only)"}
        </button>
        <button
          type="button"
          disabled={busy || allowed === null || allowed === true}
          onClick={() => void save(true)}
          className="min-h-11 rounded-lg border border-emerald-300/40 bg-emerald-400/15 px-4 text-sm font-bold text-emerald-100 transition hover:bg-emerald-400/25 disabled:opacity-40"
        >
          {th ? "เปิดบัญชีจริง" : "Open real accounts"}
        </button>
      </div>

      {message && (
        <p role="status" className="mt-3 text-xs font-semibold text-amber-100">
          {message}
        </p>
      )}
    </section>
  );
}
