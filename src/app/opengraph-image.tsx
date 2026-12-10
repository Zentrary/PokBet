import { ImageResponse } from "next/og";
import { SITE_HOST } from "@/lib/site";

export const alt = "TCGBet | card pack opening platform";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Social share image.
 * BC dark (#13151a) + TCGBet green (#2fdf7a)
 * — matches the redesign locked in DESIGN.md. No violet/cyan gradients.
 */
export default async function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          height: "100%",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#13151a",
          padding: "72px",
          color: "#eef1f3",
          fontFamily: "sans-serif",
          position: "relative",
        }}
      >
        {/* faint dot grid — same texture as the homepage hero */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: "radial-gradient(rgba(47, 223, 122, 0.18) 1.5px, transparent 1.6px)",
            backgroundSize: "26px 26px",
            opacity: 0.55,
          }}
        />
        {/* warm foil glow behind the headline */}
        <div
          style={{
            position: "absolute",
            top: -160,
            right: -160,
            width: 420,
            height: 420,
            borderRadius: "50%",
            background: "rgba(47, 223, 122, 0.14)",
          }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: 18, position: "relative" }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "#2fdf7a",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 800,
              color: "#0a1a12",
            }}
          >
            T
          </div>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 700, letterSpacing: 1, color: "#eef1f3" }}>
            <span>TCG</span><span style={{ color: "#2fdf7a" }}>Bet</span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18, position: "relative" }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 62, fontWeight: 800, lineHeight: 1.08, maxWidth: 920 }}>
            <span>Rip the classics.</span>
            <span>Keep them in your vault.</span>
          </div>
          <div style={{ fontSize: 28, color: "rgba(255,255,255,0.55)", maxWidth: 860 }}>
            Real card catalog · 1999 to today · instant point buyback · physical shipping
          </div>
        </div>

        <div style={{ display: "flex", gap: 14, fontSize: 22, color: "rgba(255,255,255,0.45)", position: "relative" }}>
          <span style={{ color: "#2fdf7a" }}>{SITE_HOST}</span>
          <span>·</span>
          <span>Server-verified rolls</span>
          <span>·</span>
          <span>18+</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
