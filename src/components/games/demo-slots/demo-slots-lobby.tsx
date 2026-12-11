"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Search } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import {
  DEMO_SLOTS,
  DEMO_SLOT_PROVIDERS,
  demoSlotCounts,
  type DemoSlotProvider,
} from "@/lib/demo-slots";
import "./demo-slots.css";

type ProviderFilter = DemoSlotProvider | "all";

/** Standalone catalogue for provider demos; every tile routes to this site's iframe player. */
export function DemoSlotsLobby() {
  const { lang } = useI18n();
  const th = lang === "th";
  const [provider, setProvider] = useState<ProviderFilter>("all");
  const [query, setQuery] = useState("");

  const counts = useMemo(() => demoSlotCounts(), []);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DEMO_SLOTS.filter(
      (slot) =>
        (provider === "all" || slot.provider === provider) &&
        (q === "" || slot.name.toLowerCase().includes(q)),
    );
  }, [provider, query]);

  return (
    <div className="dsl-shell">
      <div className="dsl-layout">
        <header className="dsl-top">
          <Link href="/games" className="dsl-back">
            <ArrowLeft aria-hidden="true" />
            <span>{th ? "เกมทั้งหมด" : "All games"}</span>
          </Link>
          <span className="dsl-top-label">{th ? "สล็อตเดโม" : "PARTNER DEMOS"}</span>
        </header>

        <section className="dsl-intro" aria-labelledby="dsl-page-title">
          <div className="dsl-intro-copy">
            <p className="dsl-eyebrow">{th ? "คลังค่ายพันธมิตร · โหมดทดลอง" : "PARTNER CATALOGUE · FUN MODE"}</p>
            <h1 id="dsl-page-title">{th ? "สล็อตเดโม" : "Demo slots"}</h1>
            <p>
              {th
                ? "เลือกเกมแล้วทดลองเล่นในหน้าเว็บนี้ เครดิตเป็นของเกมทดลอง ไม่ใช้พอยต์ในกระเป๋าเว็บ"
                : "Pick a title to play in this site. Demos use provider credits, not points from your site wallet."}
            </p>
          </div>
          <div className="dsl-stats" aria-label={th ? "จำนวนเกมและค่าย" : "Catalogue size"}>
            <div>
              <strong>{DEMO_SLOTS.length}</strong>
              <span>{th ? "เกม" : "games"}</span>
            </div>
            <div>
              <strong>{DEMO_SLOT_PROVIDERS.length}</strong>
              <span>{th ? "ค่าย" : "providers"}</span>
            </div>
          </div>
        </section>

        <section className="dsl-browser" aria-label={th ? "ค้นหาและกรองเกม" : "Search and filter games"}>
          <div className="dsl-toolbar">
            <div className="dsl-filters" role="group" aria-label={th ? "กรองตามค่ายเกม" : "Filter by provider"}>
              <button
                type="button"
                className={provider === "all" ? "dsl-chip is-active" : "dsl-chip"}
                aria-pressed={provider === "all"}
                onClick={() => setProvider("all")}
              >
                {th ? "ทั้งหมด" : "All"}<span>{DEMO_SLOTS.length}</span>
              </button>
              {DEMO_SLOT_PROVIDERS.map((name) => (
                <button
                  key={name}
                  type="button"
                  className={provider === name ? "dsl-chip is-active" : "dsl-chip"}
                  aria-pressed={provider === name}
                  onClick={() => setProvider(name)}
                >
                  {name}<span>{counts[name]}</span>
                </button>
              ))}
            </div>
            <label className="dsl-search">
              <Search aria-hidden="true" />
              <span className="sr-only">{th ? "ค้นหาชื่อเกม" : "Search game name"}</span>
              <input
                type="search"
                value={query}
                placeholder={th ? "ค้นหาชื่อเกม…" : "Search game name…"}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
          <p className="dsl-results" aria-live="polite">
            {th
              ? `แสดง ${filtered.length} จาก ${DEMO_SLOTS.length} เกม`
              : `Showing ${filtered.length} of ${DEMO_SLOTS.length} games`}
          </p>
        </section>

        {filtered.length === 0 ? (
          <p className="dsl-empty">{th ? "ไม่พบเกมที่ค้นหา" : "No games match your search."}</p>
        ) : (
          <div className="dsl-grid">
            {filtered.map((slot) => (
              <Link key={slot.id} href={`/games/demo-slots/${slot.id}`} className="dsl-card">
                <span className="dsl-cover">
                  <Image
                    src={slot.image}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 46vw, (max-width: 1024px) 30vw, 220px"
                    loading="lazy"
                  />
                </span>
                <span className="dsl-provider">{slot.provider}</span>
                <span className="dsl-card-title">{slot.name}</span>
                <span className="dsl-play">
                  {th ? "ทดลองเล่น" : "Play demo"}
                  <ArrowRight aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
