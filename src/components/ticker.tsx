"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { fmt } from "@/lib/utils";

/**
 * "when" is a receipt timestamp, not a countdown — no urgency clock on purpose.
 * The clock lives outside render (called from event handlers only) so the component stays pure.
 */
function pulledAt(iso: string, lang: string) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return lang === "th" ? "เมื่อสักครู่" : "just now";
  if (mins < 60) return lang === "th" ? `${mins} นาทีที่แล้ว` : `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return lang === "th" ? `${h} ชม.ที่แล้ว` : `${h}h ago`;
  return lang === "th" ? `${Math.floor(h / 24)} วันที่แล้ว` : `${Math.floor(h / 24)}d ago`;
}
import { CardImage } from "@/components/card-image";
import { Flame } from "lucide-react";

export type Hit = {
  id: number;
  created_at: string;
  card_name: string;
  image_large: string | null;
  image_small: string | null;
  tier_name_th: string;
  tier_name_en: string;
  tier_color: string;
  player_name: string | null;
  pack_name: string;
  buyback_points: number | null;
};

export function LiveTicker({ initialHits = null }: { initialHits?: Hit[] | null }) {
  const { lang, t } = useI18n();
  const [hits, setHits] = useState<Hit[]>(initialHits ?? []);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const load = async () => {
      const { data } = await supabase
        .from("tcg_v_recent_hits")
        .select("id,created_at,card_name,image_large,image_small,tier_name_th,tier_name_en,tier_color,player_name,pack_name,buyback_points")
        .order("created_at", { ascending: false })
        .limit(16);
      if (mounted.current && data) setHits(data as Hit[]);
    };
    void load();
    const timer = setInterval(() => void load(), 25000);
    let ch: ReturnType<typeof supabase.channel> | null = null;
    void supabase.auth.getSession().then(({ data }) => {
      if (!data.session || !mounted.current) return;
      ch = supabase
        .channel("live-hits")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "tcg_pull_items" }, () => void load())
        .subscribe();
    });
    return () => {
      mounted.current = false;
      clearInterval(timer);
      if (ch) void supabase.removeChannel(ch);
    };
  }, []);

  if (!hits.length) {
    return (
      <div className="rounded-[20px] border border-dashed border-[rgba(234,217,176,0.2)] bg-[#1e1a16]/60 px-4 py-6 text-center text-sm text-[#a79b84]">
        {lang === "th" ? "ยังไม่มีการ์ดออกจากซองในรอบนี้ — ซองแรกของวันนี้อาจเป็นของคุณ" : "No cards have left a pack yet this session — the first one might be yours."}
      </div>
    );
  }

  return (
    <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
      {hits.map((h) => (
        <div
          key={h.id}
          className="group relative w-[150px] shrink-0 overflow-hidden rounded-[14px] border border-[rgba(234,217,176,0.12)] bg-[#171310] p-1.5 transition duration-300 hover:-translate-y-1 hover:border-gold/45 hover:shadow-[5px_5px_0_rgba(224,168,46,0.28)]"
        >
          <div className="relative aspect-[5/7] w-full overflow-hidden rounded-[9px] bg-ink">
            <CardImage
              src={h.image_small || h.image_large}
              fallbackSrc={h.image_large}
              alt={h.card_name}
              className="rounded-[9px]"
            />
            <div className="pointer-events-none absolute inset-0 holo-shine opacity-25" />
            <div
              className="absolute left-1 top-1 rounded-[7px] px-1.5 py-0.5 font-mono text-[8px] font-bold uppercase tracking-wide"
              style={{ background: `${h.tier_color}22`, color: h.tier_color, border: `1px solid ${h.tier_color}55` }}
            >
              {lang === "th" ? h.tier_name_th : h.tier_name_en}
            </div>
          </div>
          <div className="px-0.5 pt-1.5">
            <div className="truncate text-[11px] font-semibold text-paper/90">{h.card_name}</div>
            <div className="mt-0.5 flex items-center justify-between gap-1 text-[9px] text-muted">
              <span className="truncate">@{h.player_name || "collector"}</span>
              <span className="flex shrink-0 items-center gap-0.5 font-mono tabular-nums text-gold/80">
                <Flame className="h-2.5 w-2.5" /> {fmt(h.buyback_points ?? 0)}
              </span>
            </div>
            <div className="mt-0.5 truncate font-mono text-[9px] uppercase tracking-wide text-muted/60">
              {pulledAt(h.created_at, lang)}
              {h.pack_name ? ` · ${h.pack_name}` : ""}
            </div>
          </div>
        </div>
      ))}
      <div className="sr-only">{t("home.ticker")}</div>
    </div>
  );
}
