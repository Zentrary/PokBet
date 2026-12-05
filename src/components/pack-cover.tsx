"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";

export type CoverPack = {
  slug: string;
  name: string;
  name_en: string | null;
  config?: {
    logo?: string | null;
    symbol?: string | null;
    cards_per_pack?: number;
  } | null;
};

/** TCGdex asset URLs sometimes arrive without a file extension — add .webp so they actually load. */
function asset(url?: string | null): string | null {
  if (!url) return null;
  const clean = url.trim();
  if (!clean) return null;
  if (clean.startsWith("/")) return clean;
  return /\.(webp|png|jpe?g|gif|svg|avif)$/i.test(clean) ? clean : `${clean}.webp`;
}

function hue(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return h;
}

function cleanTitle(raw: string) {
  return raw
    .replace(/^ซอง\s*/, "")
    .replace(/\s*(booster(\s*pack)?|pack|ซอง)\s*$/i, "")
    .trim() || raw;
}

/**
 * Sealed booster-pack cover — a single foil sleeve, nothing drawn around it.
 * The image IS the pack: serrated seals and crimped edges are baked in.
 * Identity is the set logo (or the title in metallic type) plus a small meta strip.
 */
export function PackCover({ pack, className }: { pack: CoverPack; className?: string }) {
  const h = hue(pack.slug);
  const logo = asset(pack.config?.logo);
  const symbol = asset(pack.config?.symbol);
  const cards = pack.config?.cards_per_pack ?? 10;
  const title = cleanTitle(pack.name_en || pack.name);
  const [logoOk, setLogoOk] = useState(Boolean(logo));
  const [foilOk, setFoilOk] = useState(true);
  const accent2 = `hsl(${(h + 50) % 360} 90% 66%)`;

  return (
    <div
      className={cn("relative aspect-[3/4.2] w-full overflow-hidden rounded-[10px]", className)}
      style={{
        containerType: "inline-size",
        /* only the sleeve is drawn — a bare dark fallback if the foil fails to load */
        background: "#11141d",
      }}
    >
      {/* the sleeve — one layer, the whole pack */}
      {foilOk && (
        <img
          src="/foil-pack.jpg"
          alt=""
          aria-hidden
          loading="lazy"
          onError={() => setFoilOk(false)}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ filter: `hue-rotate(${h}deg) saturate(1.1) contrast(1.06)` }}
        />
      )}
      {/* soft legibility gradient — only just enough to keep the text readable */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(3,5,10,0.38)_0%,rgba(3,5,10,0.06)_30%,rgba(3,5,10,0.10)_58%,rgba(3,5,10,0.78)_100%)]" />

      <div className="relative flex h-full flex-col">
        {/* identity: set logo or title — exactly one */}
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center px-[7cqw] text-center">
          {logo && logoOk ? (
            <img
              src={logo}
              alt={title}
              onError={() => setLogoOk(false)}
              className="max-h-[46%] w-[86%] object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)]"
              loading="lazy"
            />
          ) : (
            <div className="flex w-full flex-col items-center gap-[2.5cqw]">
              <span
                className="font-display font-black uppercase leading-[1.14] text-balance break-words drop-shadow-[0_4px_16px_rgba(0,0,0,0.85)]"
                style={{
                  fontSize: "clamp(15px, 10.5cqw, 40px)",
                  letterSpacing: "0.05em",
                  backgroundImage: `linear-gradient(180deg, #ffffff 0%, #eef2fa 38%, #aeb7ca 62%, #f4f7fc 100%)`,
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                {title}
              </span>
              <span
                aria-hidden
                className="h-[3px] w-[46%] rounded-[2px]"
                style={{ background: `linear-gradient(90deg, transparent, ${accent2}, transparent)` }}
              />
            </div>
          )}

          <div
            className="mt-[4cqw] flex items-center gap-[1.6cqw] rounded-lg border border-white/15 bg-black/35 px-[4cqw] py-[1.6cqw] backdrop-blur-sm"
            style={{ maxWidth: "92%" }}
          >
            {symbol && (
              <img
                src={symbol}
                alt=""
                aria-hidden
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
                className="object-contain opacity-85"
                style={{ height: "max(8px, 3.4cqw)", width: "max(8px, 3.4cqw)" }}
                loading="lazy"
              />
            )}
            <span
              className="font-bold uppercase text-white/65"
              style={{ fontSize: "max(6px, 3.1cqw)", letterSpacing: "0.3em" }}
            >
              Trading Card Game
            </span>
          </div>
        </div>

        {/* meta strip */}
        <div className="mx-auto mb-[4.5cqw] flex w-[84%] items-center justify-between rounded-[5px] border border-white/10 bg-black/55 px-[3.5cqw] py-[2.2cqw] backdrop-blur-sm">
          <span
            className="font-display font-black uppercase"
            style={{ fontSize: "max(7px, 3.8cqw)", letterSpacing: "0.14em", color: accent2 }}
          >
            {cards} cards
          </span>
          <span
            className="font-semibold uppercase text-white/50"
            style={{ fontSize: "max(6px, 3cqw)", letterSpacing: "0.26em" }}
          >
            Sealed · TCGBet
          </span>
        </div>
      </div>
    </div>
  );
}
