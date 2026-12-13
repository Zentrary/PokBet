import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { SiteFavicon } from "@/components/site-favicon";
import { PageTitleProvider } from "@/components/page-title";
import { ViewportGuard } from "@/components/viewport-guard";
import { ChunkRecovery } from "@/components/chunk-recovery";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "TCGBet | แพลตฟอร์มเปิดซองการ์ดออนไลน์",
    // CHANGED: the brand always leads — "TCGBet | Crash", never "Crash | TCGBet".
    template: "TCGBet | %s",
  },
  description:
    "เปิดซองการ์ดสะสมออนไลน์ทุกยุค ตั้งแต่ Base Set 1999 ถึงชุดล่าสุด พร้อมแอนิเมชัน 3D ระบบคลังการ์ด ขายคืนเป็นพอยต์ และจัดส่งการ์ดจริงถึงบ้าน",
  applicationName: "TCGBet",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: "TCGBet",
    locale: "th_TH",
    url: SITE_URL,
    title: "TCGBet | แพลตฟอร์มเปิดซองการ์ดออนไลน์",
    description: "เปิดซองการ์ดสะสมออนไลน์ เก็บเข้าคลัง ขายคืนเป็นพอยต์ หรือขอรับการ์ดจริง",
  },
  twitter: {
    card: "summary_large_image",
    title: "TCGBet | แพลตฟอร์มเปิดซองการ์ดออนไลน์",
    description: "เปิดซองการ์ดสะสมออนไลน์ เก็บเข้าคลัง ขายคืนเป็นพอยต์ หรือขอรับการ์ดจริง",
  },
  robots: { index: true, follow: true },
  // CHANGED (Round 70): give crawlers the words people actually type ("TCGBet", "tcgbet",
  // "เปิดซองการ์ด"), and let Search Console verification be dropped in without a code edit.
  keywords: ["TCGBet", "tcgbet", "TCG Bet", "เปิดซองการ์ดออนไลน์", "การ์ดโปเกมอน", "กล่องสุ่มการ์ด", "ลุ้นการ์ด", "card pack opening"],
  category: "games",
  // CHANGED (Round 75): Bing/IndexNow sits behind the same idea — the verification token is an
  // env var, so the owner pastes one value in Vercel and the meta tag appears without a deploy
  // of code. Neither tag renders while the variable is unset.
  verification: {
    google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
    other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
      ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
      : {},
  },
};

/**
 * Structured data: one graph for the brand and one for the site, so Google can attach the name
 * "TCGBet" to the domain instead of guessing from the <title>.
 */
const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#org`,
      name: "TCGBet",
      alternateName: ["tcgbet", "TCG Bet"],
      url: SITE_URL,
      description:
        "แพลตฟอร์มเปิดซองการ์ดสะสมออนไลน์ การ์ดจริงจัดส่งถึงบ้าน และกล่องสุ่มไอเทมสะสม",
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#site`,
      name: "TCGBet",
      url: SITE_URL,
      inLanguage: ["th", "en"],
      publisher: { "@id": `${SITE_URL}/#org` },
    },
  ],
};

export const viewport: Viewport = {
  themeColor: "#0e1116",
  width: "device-width",
  initialScale: 1,
  // CHANGED (owner request 2026-12-11): the site is a fixed-size cabinet. Pinch/double-tap zoom
  // was leaving the layout scaled with dead bands on phones and players could not get back to
  // 100% without relaunching, so zoom is locked at the viewport level as well. Layout uses dvh
  // units throughout, so rotation still reflows; only user scaling is disabled.
  maximumScale: 1,
  userScalable: false,
  // CHANGED (Round 75 verification): without viewport-fit=cover every
  // env(safe-area-inset-*) resolves to 0 on a notched iPhone, so the sticky bet bar and the
  // opening studio sat flush against the home indicator.
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* App Router renders this <head> for every route (the `no-page-custom-font` rule targets
            the Pages Router, where a <link> in one page only applied to that page), so the family
            set is loaded once for the whole site. */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,400;12..96,600;12..96,700;12..96,800&family=Kanit:ital,wght@0,500;0,600;0,700;0,800;1,800&family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          // structured data is static and server-rendered; nothing user-supplied goes in here
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
        />
      </head>
      <body className="min-h-[100vh] min-h-[100dvh] antialiased">
        {/* Watches rotation / tab switches / bfcache restores and strips stray geometry. */}
        <ViewportGuard />
        {/* Reloads a tab that is still on the previous build when a game chunk 404s. */}
        <ChunkRecovery />
        <Providers>
          {/* Applies the admin-configured favicon (Admin → Settings → ไอคอนเว็บ); renders nothing. */}
          <SiteFavicon />
          <PageTitleProvider>
            <AppShell>{children}</AppShell>
          </PageTitleProvider>
        </Providers>
      </body>
    </html>
  );
}
