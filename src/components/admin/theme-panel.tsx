"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Snowflake } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import {
  fetchSiteTheme,
  setSiteThemeCache,
  SITE_FX_KEY,
  SITE_THEME_KEY,
  THEME_OPTIONS,
  type SiteTheme,
} from "@/lib/site-theme";

/**
 * Admin → Settings: the seasonal look of the whole site.
 *
 * One choice for everybody. Players cannot change it — the shell reads this setting and mounts the
 * matching particle layer + accent colour. Effects can be switched off separately (colours only),
 * which is also the fallback on `prefers-reduced-motion` devices.
 */
export function SeasonalThemePanel() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [theme, setTheme] = useState<SiteTheme>("default");
  const [effects, setEffects] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    void fetchSiteTheme().then((state) => {
      if (!alive) return;
      setTheme(state.theme);
      setEffects(state.effects);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const save = useCallback(
    async (nextTheme: SiteTheme, nextEffects: boolean) => {
      setBusy(true);
      setMessage("");
      const { error } = await supabase.rpc("tcg_admin_upsert_settings", {
        p_settings: {
          [SITE_THEME_KEY]: nextTheme,
          [SITE_FX_KEY]: nextEffects ? "1" : "0",
        },
      });
      setBusy(false);
      if (error) {
        setMessage(th ? `บันทึกไม่สำเร็จ: ${error.message}` : `Save failed: ${error.message}`);
        return;
      }
      setTheme(nextTheme);
      setEffects(nextEffects);
      setSiteThemeCache({ theme: nextTheme, effects: nextEffects });
      setMessage(th ? "อัปเดตธีมทั้งเว็บแล้ว ผู้เล่นทุกคนเห็นเหมือนกัน" : "Theme updated for every visitor.");
    },
    [th],
  );

  const preview = (id: SiteTheme) => {
    setTheme(id);
    setSiteThemeCache({ theme: id, effects });
  };

  return (
    <section className="bc-panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-white">
            <Snowflake className="h-4 w-4 text-[#59d7ff]" />
            {th ? "ธีมตามเทศกาล" : "Seasonal theme"}
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-white/55">
            {th
              ? "เลือกบรรยากาศทั้งเว็บ — หิมะ คอนเฟตตี ค้างคาว หรือละอองน้ำ พร้อมสีเน้นที่เปลี่ยนตามเทศกาล ผู้เล่นทั่วไปเปลี่ยนเองไม่ได้"
              : "Pick the atmosphere for the whole site — snow, confetti, bats or water, with matching accent colours. Players cannot override it."}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={effects}
          onClick={() => void save(theme, !effects)}
          disabled={busy || loading}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:opacity-60 ${
            effects ? "bg-[#33ff88] text-[#0a1a12]" : "border border-white/15 bg-white/5 text-white/60"
          }`}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {effects ? (th ? "เอฟเฟกต์เปิด" : "Effects on") : th ? "เอฟเฟกต์ปิด" : "Effects off"}
        </button>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
        {THEME_OPTIONS.map((option) => {
          const active = theme === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => preview(option.id)}
              className={`group relative overflow-hidden rounded-2xl border p-3 text-left transition ${
                active
                  ? "border-[#33ff88]/50 bg-[#33ff88]/[0.08] shadow-[0_18px_40px_-28px_rgba(51,255,136,0.9)]"
                  : "border-white/[0.08] bg-white/[0.02] hover:border-white/20 hover:bg-white/[0.05]"
              }`}
            >
              <span className="block h-12 w-full rounded-xl" style={{ background: option.preview }} aria-hidden />
              <span className="mt-2.5 flex items-center gap-2 text-sm font-bold text-white">
                <span aria-hidden>{option.emoji}</span>
                {option.label[th ? 0 : 1]}
                {active && <Check className="ml-auto h-4 w-4 text-[#33ff88]" />}
              </span>
              <span className="mt-0.5 block text-[11px] leading-4 text-white/45">{option.hint[th ? 0 : 1]}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void save(theme, effects)}
          disabled={busy || loading}
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#33ff88] px-5 text-sm font-bold text-[#0a1a12] hover:bg-[#34f089] disabled:opacity-60"
        >
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {th ? "บันทึกธีม" : "Save theme"}
        </button>
        <button
          type="button"
          onClick={() => preview("default")}
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 px-4 text-sm font-semibold text-white/65 hover:bg-white/5"
        >
          {th ? "ดูตัวอย่างปกติ" : "Preview default"}
        </button>
        {message && <span className="text-xs text-white/45">{message}</span>}
      </div>
    </section>
  );
}
