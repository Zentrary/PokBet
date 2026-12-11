import type { NextConfig } from "next";
import { DEMO_SLOTS } from "./src/lib/demo-slots";

// Every partner demo domain the in-site iframe player embeds. Derived from the catalogue so a
// new provider host can never be missing from frame-src (default-src 'self' alone blocks the
// frames with Chrome's "This content is blocked" error).
const demoFrameSrc = [...new Set(DEMO_SLOTS.map((slot) => new URL(slot.url).origin))].join(" ");

// The sandbox preview is embedded in the editor; keep production's anti-framing policy intact.
const sandboxPreview = process.env.NODE_ENV === "development" && Boolean(process.env.E2B_SANDBOX_ID);

// Next.js only evaluates scripts during development; in production the CSP does not need
// 'unsafe-eval'. Keeping the directive in prod would let any injected script run anywhere,
// so the two modes get materially different script-src policies.
const scriptSrc =
  process.env.NODE_ENV !== "production"
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.supabase.co"
    : "script-src 'self' 'unsafe-inline' https://*.supabase.co";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      scriptSrc,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      // Allow the inline silent WAV used to unlock the media channel on mobile.
      "media-src 'self' data:",
      // card scans live on several mirrors: tcgdex (primary), pokemontcg.io,
      // the PocketDecks raw mirror and scrydex — all must pass img-src or the
      // browser silently swaps every repaired card back to the fallback plate
      "img-src 'self' data: blob: https://assets.tcgdex.net https://*.supabase.co https://images.pokemontcg.io https://raw.githubusercontent.com https://images.scrydex.com",
      "connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co",
      // Demo slots play inside the site: the provider launch urls are embedded in iframes on
      // /games/demo-slots/[gameId], so their origins must pass frame-src.
      `frame-src 'self' ${demoFrameSrc}`,
      sandboxPreview ? "frame-ancestors *" : "frame-ancestors 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Allow the remote development preview host to load Next's client and HMR resources.
  allowedDevOrigins: ["*.e2b.app"],
  devIndicators: sandboxPreview ? false : undefined,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "assets.tcgdex.net" },
      { protocol: "https", hostname: "images.pokemontcg.io" },
      { protocol: "https", hostname: "raw.githubusercontent.com" },
      { protocol: "https", hostname: "images.scrydex.com" },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
