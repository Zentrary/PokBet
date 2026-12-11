"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import {
  DEMO_SLOTS,
  DEMO_SLOT_PROVIDERS,
  demoSlotCounts,
  type DemoSlotProvider,
} from "@/lib/demo-slots";
import "./demo-slots.css";

type ProviderFilter = DemoSlotProvider | "all";

/**
 * Standalone lobby for the third-party demo slot catalogue.
 *
 * Deliberately a separate shelf from the in-house slots (`/games`): these 100 games are
 * provider-hosted demo sessions, so the lobby only links to the in-site player page and never
 * mixes its tiles into the site's own slot shelf.
 */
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
      <header className="dsl-top">
        <Link href="/games" className="dsl-back">
          ‹ {th ? "เกมทั้งหมด" : "All games"}
        </Link>
        <div className="dsl-title">
          <span>{th ? "สล็อตเดโม · ค่ายพันธมิตร" : "Demo slots · partner providers"}</span>
          <small>
            {th
              ? "ทดลองเล่นฟรีในเกม · ไม่ต้องใช้พอยต์"
              : "Free in-game demo credits · no points used"}
          </small>
        </div>
        <div className="dsl-count">
          <small>{th ? "เกม" : "Games"}</small>
          <strong>{DEMO_SLOTS.length}</strong>
        </div>
      </header>

      <div className="dsl-controls" role="group" aria-label={th ? "กรองตามค่ายเกม" : "Filter by provider"}>
        <button
          type="button"
          className={provider === "all" ? "dsl-chip on" : "dsl-chip"}
          onClick={() => setProvider("all")}
        >
          {th ? "ทั้งหมด" : "All"} · {DEMO_SLOTS.length}
        </button>
        {DEMO_SLOT_PROVIDERS.map((name) => (
          <button
            key={name}
            type="button"
            className={provider === name ? "dsl-chip on" : "dsl-chip"}
            onClick={() => setProvider(name)}
          >
            {name} · {counts[name]}
          </button>
        ))}
        <input
          className="dsl-search"
          type="search"
          value={query}
          placeholder={th ? "ค้นหาชื่อเกม…" : "Search game name…"}
          aria-label={th ? "ค้นหาชื่อเกม" : "Search game name"}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      <p className="dsl-note">
        {th
          ? "ทุกเกมเป็นโหมดทดลอง (FUN) ที่โหลดจากเซิร์ฟเวอร์ของผู้ให้บริการและเล่นในหน้าเว็บนี้ผ่าน iframe — ไม่มีการพาออกนอกเว็บ และไม่ได้เชื่อมกับกระเป๋าพอยต์ของเว็บ"
          : "Every title is a fun-mode demo served by its provider and played inside this site in an iframe — no outbound redirects and no connection to the site points wallet."}
      </p>

      {filtered.length === 0 ? (
        <p className="dsl-empty">
          {th ? "ไม่พบเกมที่ค้นหา" : "No games match your search."}
        </p>
      ) : (
        <div className="dsl-grid">
          {filtered.map((slot) => (
            <Link key={slot.id} href={`/games/demo-slots/${slot.id}`} className="dsl-card">
              <span className="dsl-cover">
                <Image
                  src={slot.image}
                  alt={slot.name}
                  fill
                  sizes="(max-width: 640px) 45vw, (max-width: 1024px) 22vw, 15vw"
                  loading="lazy"
                />
                <span className="dsl-badge">{slot.provider}</span>
              </span>
              <h2>{slot.name}</h2>
              <span className="dsl-play">{th ? "ทดลองเล่น" : "Play demo"}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
