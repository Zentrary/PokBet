"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Banknote,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Coins,
  Dices,
  Gamepad2,
  Globe,
  History,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Search,
  Shield,
  Sparkles,
  Ticket,
  Trophy,
  UserRound,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
  Gift,
  Star,
  Users,
  FileText,
  Scale,
  HelpCircle,
} from "lucide-react";
import { FacebookIcon, InstagramIcon, TikTokIcon } from "@/components/social-icons";
import { useAuth } from "@/components/providers";
import { supabase } from "@/lib/supabase";
import { useI18n, type Lang } from "@/lib/i18n";
import { setSoundEnabled, sfx, unlockAudio } from "@/lib/sound";
import { useSoundEnabled } from "@/lib/use-sound-enabled";
import { fmt } from "@/lib/utils";
import { Button, setBodyScrollRestoreY, useBodyScrollLock } from "@/components/ui";
import { Avatar } from "@/components/avatar";

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { profile, balance, isStaff, signOut } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useSyncExternalStore(subscribeHydration, clientReady, serverReady);
  const slotOwnsSound = hydrated && /^\/games\/(aztec|solara)(?:\/|$)/.test(pathname);
  const isAdmin = pathname.startsWith("/admin");
  const [open, setOpen] = useState(false);
  const [drawerScrollY, setDrawerScrollY] = useState<number | undefined>();
  const [casinoOpen, setCasinoOpen] = useState(true);
  const [searchQ, setSearchQ] = useState("");
  const sound = useSoundEnabled();
  useBodyScrollLock(open, drawerScrollY);
  const [maintenance, setMaintenance] = useState<{ active: boolean; message: string | null }>({ active: false, message: null });
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoBroken, setLogoBroken] = useState(false);
  const [contacts, setContacts] = useState<{ key: string; label: string; url: string }[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const prevPath = useRef(pathname);
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  }, [open]);
  useEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    if (openRef.current) setBodyScrollRestoreY(0);
    setOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const closeOnDesktop = () => {
      if (window.matchMedia("(min-width: 1024px)").matches) setOpen(false);
    };
    window.addEventListener("resize", closeOnDesktop);
    return () => window.removeEventListener("resize", closeOnDesktop);
  }, []);

  useEffect(() => {
    void supabase
      .from("tcg_settings")
      .select("key,value")
      .in("key", ["store_status", "maintenance_message", "logo_url", "contact_facebook", "contact_tiktok", "contact_instagram", "contact_email"])
      .then(({ data }) => {
        const map = new Map((data ?? []).map((r) => [r.key, r.value]));
        const status = String(map.get("store_status") ?? "open").replace(/"/g, "");
        setMaintenance({
          active: status !== "open",
          message: map.get("maintenance_message") ? String(map.get("maintenance_message")).replace(/"/g, "") : null,
        });
        const logo = map.get("logo_url");
        setLogoUrl(logo ? String(logo).replace(/^"|"$/g, "").trim() || null : null);
        const clean = (k: string) => (map.get(k) ? String(map.get(k)).replace(/^"|"$/g, "").trim() : "");
        const list = [
          { key: "facebook", label: "Facebook", url: clean("contact_facebook") },
          { key: "tiktok", label: "TikTok", url: clean("contact_tiktok") },
          { key: "instagram", label: "Instagram", url: clean("contact_instagram") },
          { key: "email", label: "Email", url: clean("contact_email") },
        ].filter((c) => c.url);
        setContacts(list);
      });
  }, []);

  // Admin pages have their own shell — bypass BC shell entirely
  if (isAdmin) {
    return (
      <div className="min-h-screen bg-[#13151a]">
        {maintenance.active && (
          <div className="bg-amber-500 px-4 py-2 text-center text-xs font-semibold text-black">
            {maintenance.message || t("maintenance.default")}
          </div>
        )}
        {children}
      </div>
    );
  }

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

  const onSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQ.trim()) return;
    router.push(`/packs?q=${encodeURIComponent(searchQ.trim())}`);
    setSearchQ("");
  };

  return (
    <div className="flex min-h-[100vh] min-h-[100dvh] flex-col bg-[#13151a]">
      <a href="#main-content" className="sr-only z-[200] rounded-lg bg-[#2fdf7a] px-4 py-2 text-sm font-bold text-[#0a1a12] focus:not-sr-only focus:absolute focus:left-3 focus:top-3">
        {t("skip.main")}
      </a>
      {maintenance.active && (
        <div className="bg-amber-500 px-4 py-2 text-center text-xs font-semibold text-black">
          {maintenance.message || t("maintenance.default")}
        </div>
      )}

      {/* DESKTOP SIDEBAR — BC.GAME style */}
      <aside
        className={`hidden lg:flex fixed left-0 top-0 z-40 h-[100dvh] flex-col border-r border-white/[0.06] bg-[#1a1d24] transition-all duration-200 ${sidebarCollapsed ? "w-[64px]" : "w-[240px]"}`}
      >
        {/* Logo row */}
        <div className="flex h-[56px] shrink-0 items-center gap-2 border-b border-white/[0.06] px-3">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            {logoUrl && !logoBroken ? (
              <img src={logoUrl} alt="" aria-hidden onError={() => setLogoBroken(true)} className="h-8 w-8 shrink-0 rounded-lg object-contain bg-white/5" />
            ) : (
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2fdf7a] text-[14px] font-black text-[#0a1a12]">B</div>
            )}
            {!sidebarCollapsed && <span className="font-display text-[17px] font-extrabold tracking-tight text-white">BC.GAME</span>}
          </Link>
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="ml-auto flex h-7 w-7 items-center justify-center rounded-lg text-white/40 hover:bg-white/5 hover:text-white"
            aria-label="toggle sidebar"
          >
            <Menu className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden scroll-slim px-2 py-3">
          {!sidebarCollapsed && (
            <>
              {/* Application promo */}
              <div className="mb-2 rounded-xl bg-[#252830] p-3 border border-white/[0.05]">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-white">Application</div>
                    <div className="mt-0.5 text-[11px] leading-tight text-white/50">Unlock Exclusive App Rewards</div>
                  </div>
                  <div className="h-10 w-14 shrink-0 rounded-lg bg-gradient-to-br from-[#2fdf7a]/20 to-[#1a1d24] border border-white/5 flex items-center justify-center">
                    <Gift className="h-5 w-5 text-[#2fdf7a]" />
                  </div>
                </div>
              </div>

              {/* DEPOSIT DASH */}
              <Link href="/account/topup" className="mb-2 flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#1a7a3a] to-[#2fdf7a] p-2.5 border border-white/10 hover:brightness-110 transition">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-black uppercase tracking-wider text-white">DEPOSIT DASH</div>
                  <div className="text-[10px] font-semibold leading-tight text-white/90">Up to THB 169,758.40 + 1500 Free Spins</div>
                </div>
                <div className="shrink-0 rounded-lg bg-white/20 px-1.5 py-1 text-[10px] font-black text-white">168%</div>
              </Link>

              {/* BC Token */}
              <div className="mb-3 flex items-center gap-2 rounded-xl bg-[#252830] px-3 py-2.5 border border-white/[0.05]">
                <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#2fdf7a]/20 text-[#2fdf7a]">
                  <Coins className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-bold text-white/70">BC Token</div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-bold text-white">$0.0308675</span>
                    <span className="text-[11px] font-semibold text-[#2fdf7a]">↗ 1.63%</span>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-white/20" />
              </div>
            </>
          )}

          {/* Nav */}
          <nav className="space-y-1">
            {/* Casino */}
            <div>
              <button
                onClick={() => !sidebarCollapsed && setCasinoOpen((v) => !v)}
                className={`bc-sidebar-item w-full justify-between ${isActive("/games") || isActive("/packs") || isActive("/lootbox") ? "active" : ""}`}
              >
                <span className="flex items-center gap-2.5">
                  <Dices className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span>Casino</span>}
                </span>
                {!sidebarCollapsed && <ChevronDown className={`h-3.5 w-3.5 transition ${casinoOpen ? "rotate-180" : ""}`} />}
              </button>
              {!sidebarCollapsed && casinoOpen && (
                <div className="ml-2 mt-1 space-y-0.5 border-l border-white/5 pl-3">
                  <Link href="/games" className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${isActive("/games") ? "bg-white/10 text-white" : "text-white/50 hover:bg-white/5 hover:text-white"}`}>
                    <Gamepad2 className="h-3.5 w-3.5" /> {lang === "th" ? "ล็อบบี้" : "Lobby"}
                  </Link>
                  <Link href="/packs" className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${isActive("/packs") ? "bg-white/10 text-white" : "text-white/50 hover:bg-white/5 hover:text-white"}`}>
                    <Layers className="h-3.5 w-3.5" /> {t("nav.packs")}
                  </Link>
                  <Link href="/lootbox" className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${isActive("/lootbox") ? "bg-white/10 text-white" : "text-white/50 hover:bg-white/5 hover:text-white"}`}>
                    <Gift className="h-3.5 w-3.5" /> {t("nav.lootbox")}
                  </Link>
                  <Link href="/live" className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] ${isActive("/live") ? "bg-white/10 text-white" : "text-white/50 hover:bg-white/5 hover:text-white"}`}>
                    <Zap className="h-3.5 w-3.5" /> Live Hits
                  </Link>
                </div>
              )}
            </div>

            <Link href="/games" className={`bc-sidebar-item ${isActive("/games") && !casinoOpen ? "active" : ""}`}>
              <Trophy className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Sports</span>} {!sidebarCollapsed && <span className="ml-auto text-[10px] rounded bg-white/10 px-1 py-0.5 text-white/50">Soon</span>}
            </Link>
            <Link href="/lottery" className={`bc-sidebar-item ${isActive("/lottery") ? "active" : ""}`}>
              <Ticket className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>{lang === "th" ? "ล็อตเตอรี่" : "Lottery"}</span>}
            </Link>
            <Link href="/games" className="bc-sidebar-item">
              <Sparkles className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Crypto Futures</span>}
            </Link>
            <Link href="/packs" className="bc-sidebar-item">
              <Star className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Promotions</span>}
            </Link>
            <Link href="/leaderboard" className={`bc-sidebar-item ${isActive("/leaderboard") ? "active" : ""}`}>
              <Trophy className="h-4 w-4 shrink-0 text-[#f59e0b]" /> {!sidebarCollapsed && <span className="text-[#f59e0b]">VIP Club</span>}
            </Link>
            <Link href="/account/profile" className="bc-sidebar-item">
              <Users className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Referral</span>}
            </Link>
            <Link href="/help" className="bc-sidebar-item">
              <HelpCircle className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Forum</span>}
            </Link>
            <Link href="/legal" className="bc-sidebar-item">
              <Shield className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Provably Fair</span>}
            </Link>
            <Link href="/legal" className="bc-sidebar-item">
              <Scale className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Responsible Gambling</span>}
            </Link>
            <Link href="/help" className="bc-sidebar-item">
              <FileText className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>Blog</span>}
            </Link>

            {isStaff && (
              <Link href="/admin" className={`bc-sidebar-item ${isActive("/admin") ? "active" : ""}`}>
                <LayoutDashboard className="h-4 w-4 shrink-0" /> {!sidebarCollapsed && <span>{t("nav.admin")}</span>}
              </Link>
            )}
          </nav>

          {!sidebarCollapsed && contacts.length > 0 && (
            <div className="mt-4 border-t border-white/5 pt-3">
              <div className="flex flex-wrap gap-1.5">
                {contacts.map((c) => {
                  const href = c.key === "email" ? `mailto:${c.url}` : c.url.startsWith("http") ? c.url : `https://${c.url}`;
                  const Icon = c.key === "facebook" ? FacebookIcon : c.key === "instagram" ? InstagramIcon : c.key === "tiktok" ? TikTokIcon : Mail;
                  return (
                    <a key={c.key} href={href} target="_blank" rel="noopener noreferrer" className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/5 text-white/50 hover:bg-white/10 hover:text-white">
                      <Icon className="h-3.5 w-3.5" />
                    </a>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {!sidebarCollapsed && profile && (
          <div className="border-t border-white/[0.06] p-2">
            <div className="flex items-center gap-2 rounded-xl bg-[#252830] px-2.5 py-2">
              <Avatar src={profile.avatar_url} name={profile.display_name || profile.username} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">{profile.display_name || profile.username}</div>
                <div className="flex items-center gap-1 text-[11px] text-[#2fdf7a] font-mono">● {fmt(balance)} pts</div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* MAIN COLUMN */}
      <div className={`flex flex-1 flex-col transition-all duration-200 ${sidebarCollapsed ? "lg:ml-[64px]" : "lg:ml-[240px]"}`}>
        {/* TOP BAR */}
        <header className="sticky top-0 z-30 flex h-[56px] shrink-0 items-center gap-2 border-b border-white/[0.06] bg-[#13151a]/90 px-3 backdrop-blur-xl sm:px-4 lg:px-4">
          {/* Mobile hamburger */}
          <button
            onClick={() => {
              if (!open) setDrawerScrollY(window.scrollY);
              setOpen(true);
            }}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-white/70 hover:bg-white/10 lg:hidden"
            aria-label="menu"
            aria-expanded={open}
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Logo mobile only */}
          <Link href="/" className="flex items-center gap-1.5 lg:hidden">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2fdf7a] text-[13px] font-black text-[#0a1a12]">B</div>
            <span className="font-display text-[15px] font-extrabold tracking-tight text-white">BC.GAME</span>
          </Link>

          {/* Search bar — desktop */}
          <form onSubmit={onSearch} className="hidden flex-1 max-w-[360px] items-center gap-2 lg:flex ml-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={lang === "th" ? "ค้นหาเกม, ซองการ์ด..." : "Search games, packs..."}
                className="h-9 w-full rounded-xl border border-white/10 bg-[#1e2026] pl-9 pr-3 text-[13px] text-white placeholder:text-white/30 outline-none focus:border-[#2fdf7a]/40 focus:ring-2 focus:ring-[#2fdf7a]/15"
              />
            </div>
          </form>

          {/* Search icon mobile */}
          <Link href="/packs" className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/[0.06] text-white/60 hover:bg-white/10 lg:hidden ml-auto">
            <Search className="h-4 w-4" />
          </Link>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {profile && (
              <Link
                href="/account"
                className="flex items-center gap-1.5 rounded-xl border border-[#2fdf7a]/30 bg-[#2fdf7a]/10 px-2.5 py-1.5 text-xs font-bold text-[#2fdf7a] sm:hidden"
              >
                <Coins className="h-3.5 w-3.5" />
                <span className="font-mono tabular-nums">{fmt(balance)}</span>
              </Link>
            )}

            {!slotOwnsSound && (
              <button
                aria-label="sound"
                aria-pressed={sound}
                onClick={() => {
                  const v = !sound;
                  setSoundEnabled(v);
                  if (v) {
                    unlockAudio();
                    sfx.coin();
                  }
                }}
                className="hidden h-9 w-9 items-center justify-center rounded-xl text-white/40 hover:bg-white/5 hover:text-white sm:flex"
              >
                {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
            )}

            <div className="hidden items-center gap-1 sm:flex">
              <div className="flex overflow-hidden rounded-xl border border-white/10 text-xs">
                {(["th", "en"] as Lang[]).map((l) => (
                  <button
                    key={l}
                    onClick={() => setLang(l)}
                    className={`px-2.5 py-1.5 font-semibold uppercase ${lang === l ? "bg-white text-[#13151a]" : "bg-[#1e2026] text-white/50 hover:text-white"}`}
                  >
                    {l}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#1e2026] px-2.5 py-1.5 text-xs font-bold text-white">
                <Globe className="h-3.5 w-3.5 text-white/40" /> THB
              </div>
            </div>

            {profile ? (
              <>
                <Link href="/account" className="hidden items-center gap-1.5 rounded-xl border border-[#2fdf7a]/25 bg-[#2fdf7a]/10 px-3 py-2 text-sm font-bold text-[#2fdf7a] sm:flex">
                  <Coins className="h-4 w-4" /> {fmt(balance)}
                </Link>
                <div className="relative hidden items-center gap-2 sm:flex">
                  <button
                    onClick={() => setMenuOpen((v) => !v)}
                    className="flex items-center gap-2 rounded-xl px-1 py-1 transition hover:bg-white/5"
                    aria-label="profile menu"
                  >
                    <Avatar src={profile.avatar_url} name={profile.display_name || profile.username} size={32} />
                    <span className="max-w-24 truncate text-sm text-white/70 hidden xl:inline">{profile.display_name || profile.username}</span>
                  </button>
                  {menuOpen && (
                    <>
                      <button className="fixed inset-0 z-40 cursor-default" onClick={() => setMenuOpen(false)} aria-hidden />
                      <div className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-2xl border border-white/10 bg-[#1e2026] py-1.5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.95)]">
                        <div className="px-3.5 pb-1.5 pt-1 text-[12px] text-white/30">@{profile.username}</div>
                        {[
                          { href: "/account/profile", label: t("nav.myprofile"), icon: UserRound },
                          { href: "/account/game-guide", label: t("nav.game-guide"), icon: BookOpen },
                          { href: "/account/topup", label: t("wallet.topup"), icon: Wallet },
                          { href: "/account/withdraw", label: t("wallet.withdraw"), icon: Banknote },
                          { href: "/account/vault", label: t("nav.vault"), icon: Layers },
                          { href: "/account/history", label: t("wallet.historyAll"), icon: History },
                          { href: "/account", label: t("nav.wallet"), icon: Coins },
                        ].map((m) => (
                          <Link key={m.href} href={m.href} className="flex items-center gap-2.5 px-3.5 py-2 text-sm text-white/60 transition hover:bg-white/5 hover:text-white">
                            <m.icon className="h-4 w-4" /> {m.label}
                          </Link>
                        ))}
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            void signOut();
                          }}
                          className="flex w-full items-center gap-2.5 border-t border-white/5 px-3.5 py-2 text-sm text-red-300/80 transition hover:bg-white/5 hover:text-red-300"
                        >
                          <LogOut className="h-4 w-4" /> {t("nav.logout")}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link href="/login">
                  <Button variant="ghost" size="sm" className="rounded-xl">
                    {t("nav.login")}
                  </Button>
                </Link>
                <Link href="/register">
                  <Button size="sm" className="rounded-xl bg-[#2fdf7a] text-[#0a1a12] hover:bg-[#34f089]">
                    {t("nav.register")}
                  </Button>
                </Link>
              </div>
            )}

            {/* Mobile auth shortcut */}
            {!profile && (
              <Link href="/register" className="flex sm:hidden">
                <span className="inline-flex h-9 items-center justify-center rounded-xl bg-[#2fdf7a] px-4 text-sm font-bold text-[#0a1a12]">Sign Up</span>
              </Link>
            )}
          </div>
        </header>

        {/* Mobile drawer overlay */}
        {open && (
          <div id="mobile-drawer" role="dialog" aria-modal="true" aria-label="menu" className="fixed inset-0 z-[95] flex flex-col bg-[#13151a] lg:hidden" onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest("a[href]")) {
              setBodyScrollRestoreY(0);
              setOpen(false);
            }
          }}>
            <div className="mx-auto flex h-[56px] w-full shrink-0 items-center gap-3 border-b border-white/10 px-4">
              <Link href="/" className="flex shrink-0 items-center gap-2" onClick={() => setOpen(false)}>
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2fdf7a] text-sm font-black text-[#0a1a12]">B</div>
                <span className="font-display text-lg font-extrabold tracking-tight text-white">BC.GAME</span>
              </Link>
              <button onClick={() => setOpen(false)} className="ml-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-white/70">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-24 pt-2">
              {/* search mobile */}
              <form onSubmit={(e) => { e.preventDefault(); if (searchQ.trim()) { router.push(`/packs?q=${encodeURIComponent(searchQ.trim())}`); setOpen(false); } }} className="mb-3 flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                  <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder={lang === "th" ? "ค้นหา..." : "Search..."} className="h-10 w-full rounded-xl border border-white/10 bg-[#1e2026] pl-9 pr-3 text-sm text-white placeholder:text-white/30 outline-none" />
                </div>
                <Button type="submit" size="sm" className="h-10 rounded-xl"><Search className="h-4 w-4" /></Button>
              </form>

              <div className="space-y-1">
                <button onClick={() => setCasinoOpen((v) => !v)} className="flex w-full items-center justify-between rounded-xl bg-white/5 px-3 py-3 text-sm font-semibold text-white">
                  <span className="flex items-center gap-2"><Dices className="h-4 w-4 text-[#2fdf7a]" /> Casino</span>
                  <ChevronDown className={`h-4 w-4 transition ${casinoOpen ? "rotate-180" : ""}`} />
                </button>
                {casinoOpen && (
                  <div className="ml-2 space-y-1 border-l border-white/5 pl-3">
                    <Link href="/games" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white"><Gamepad2 className="h-4 w-4" /> {lang === "th" ? "คาสิโนล็อบบี้" : "Casino Lobby"}</Link>
                    <Link href="/packs" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white"><Layers className="h-4 w-4" /> {t("nav.packs")}</Link>
                    <Link href="/lootbox" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white"><Gift className="h-4 w-4" /> {t("nav.lootbox")}</Link>
                    <Link href="/live" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-white/60 hover:bg-white/5 hover:text-white"><Zap className="h-4 w-4" /> Live</Link>
                  </div>
                )}
                {[
                  { href: "/lottery", label: lang === "th" ? "ล็อตเตอรี่" : "Lottery", icon: Ticket },
                  { href: "/leaderboard", label: "VIP Club", icon: Trophy },
                  { href: "/help", label: "Support", icon: HelpCircle },
                  { href: "/legal", label: "Provably Fair", icon: Shield },
                ].map((l) => (
                  <Link key={l.href} href={l.href} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-sm ${isActive(l.href) ? "bg-[#2fdf7a]/15 text-[#2fdf7a]" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
                    <l.icon className="h-4 w-4" /> {l.label}
                  </Link>
                ))}
                {isStaff && (
                  <Link href="/admin" className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm text-white/70 hover:bg-white/5">
                    <LayoutDashboard className="h-4 w-4" /> {t("nav.admin")}
                  </Link>
                )}
              </div>

              {profile ? (
                <div className="mt-4 rounded-2xl border border-white/5 bg-[#1e2026] p-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={profile.avatar_url} name={profile.display_name || profile.username} size={36} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{profile.display_name || profile.username}</div>
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#2fdf7a]"><Coins className="h-3.5 w-3.5" /> {fmt(balance)} pts</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-1.5">
                    {[
                      { href: "/account/profile", label: t("nav.myprofile"), icon: UserRound },
                      { href: "/account", label: t("nav.wallet"), icon: Coins },
                      { href: "/account/vault", label: t("nav.vault"), icon: Layers },
                      { href: "/account/topup", label: t("wallet.topup"), icon: Wallet },
                    ].map((m) => (
                      <Link key={m.href} href={m.href} className="flex items-center gap-2 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2.5 text-xs font-medium text-white/70">
                        <m.icon className="h-4 w-4" /> {m.label}
                      </Link>
                    ))}
                  </div>
                  <Button variant="outline" className="mt-3 w-full border-red-400/20 text-red-300 hover:bg-red-500/10" onClick={() => { setOpen(false); void signOut(); }}>
                    <LogOut className="h-4 w-4" /> {t("nav.logout")}
                  </Button>
                </div>
              ) : (
                <div className="mt-4 flex gap-2">
                  <Link href="/login" className="flex-1"><Button variant="ghost" className="w-full rounded-xl"> {t("nav.login")} </Button></Link>
                  <Link href="/register" className="flex-1"><Button className="w-full rounded-xl"> {t("nav.register")} </Button></Link>
                </div>
              )}

              <div className="mt-4 flex gap-2">
                {(["th", "en"] as Lang[]).map((l) => (
                  <button key={l} onClick={() => setLang(l)} className={`flex-1 rounded-xl border py-2.5 text-sm font-bold uppercase ${lang === l ? "border-[#2fdf7a] bg-[#2fdf7a] text-[#0a1a12]" : "border-white/10 bg-white/5 text-white/50"}`}>{l}</button>
                ))}
              </div>
            </div>
          </div>
        )}

        <main id="main-content" className="flex-1">
          {children}
        </main>

        <footer className="mt-12 border-t border-white/[0.06] bg-[#0f1115]">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 lg:px-6 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2fdf7a] text-sm font-black text-[#0a1a12]">B</div>
                <span className="font-display text-lg font-extrabold text-white">BC.GAME</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-white/40">
                {t("footer.tagline")} — {lang === "th" ? "เล่นอย่างมีสติ 18+" : "Play responsibly 18+"}
              </p>
              <div className="mt-3 flex gap-1.5">
                {contacts.map((c) => {
                  const href = c.key === "email" ? `mailto:${c.url}` : c.url.startsWith("http") ? c.url : `https://${c.url}`;
                  const Icon = c.key === "facebook" ? FacebookIcon : c.key === "instagram" ? InstagramIcon : c.key === "tiktok" ? TikTokIcon : Mail;
                  return (
                    <a key={c.key} href={href} target="_blank" rel="noopener noreferrer" className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/5 text-white/40 hover:bg-white/10 hover:text-white">
                      <Icon className="h-4 w-4" />
                    </a>
                  );
                })}
              </div>
            </div>
            <div className="text-sm">
              <div className="mb-2 font-semibold text-white/80">{t("footer.platform")}</div>
              <ul className="space-y-1.5 text-white/45">
                <li><Link href="/packs" className="hover:text-white">{t("nav.packs")}</Link></li>
                <li><Link href="/games" className="hover:text-white">{t("nav.games")}</Link></li>
                <li><Link href="/lottery" className="hover:text-white">{t("nav.lottery")}</Link></li>
                <li><Link href="/account/vault" className="hover:text-white">{t("nav.vault")}</Link></li>
                <li><Link href="/leaderboard" className="hover:text-white">{t("nav.leaderboard")}</Link></li>
              </ul>
            </div>
            <div className="text-sm">
              <div className="mb-2 font-semibold text-white/80">{t("footer.support")}</div>
              <ul className="space-y-1.5 text-white/45">
                <li><Link href="/help" className="hover:text-white">FAQ</Link></li>
                <li><Link href="/legal" className="hover:text-white">{t("footer.terms")}</Link></li>
                <li><Link href="/status" className="hover:text-white">{t("footer.status")}</Link></li>
              </ul>
            </div>
            <div className="text-sm">
              <div className="mb-2 font-semibold text-white/80">{lang === "th" ? "ภาษา" : "Language"}</div>
              <div className="flex gap-1.5">
                {(["th", "en"] as Lang[]).map((l) => (
                  <button key={l} onClick={() => setLang(l)} className={`rounded-xl px-3 py-1.5 text-xs font-bold uppercase ${lang === l ? "bg-white text-[#0f1115]" : "bg-white/5 text-white/50 hover:text-white"}`}>{l}</button>
                ))}
              </div>
              <div className="mt-3 text-xs text-white/30">© 2026 TCGBet · {t("footer.copy")}</div>
            </div>
          </div>
          <div className="border-t border-white/5 px-4 py-3 text-center text-[11px] text-white/25 pb-[max(1rem,env(safe-area-inset-bottom))] lg:pb-3">
            Crypto gambling is high risk — 18+ only. Play responsibly.
          </div>
        </footer>
      </div>

      {/* MOBILE BOTTOM TAB BAR — BC.GAME style */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex h-[64px] items-stretch border-t border-white/[0.06] bg-[#1e2026] pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="mobile navigation">
        {[
          { id: "menu", label: lang === "th" ? "เมนู" : "Menu", icon: Menu, action: () => { if (!open) setDrawerScrollY(window.scrollY); setOpen(true); }, active: open },
          { id: "search", label: lang === "th" ? "ค้นหา" : "Search", icon: Search, href: "/packs" },
          { id: "casino", label: lang === "th" ? "คาสิโน" : "Casino", icon: Dices, href: "/games", active: isActive("/games") },
          { id: "sports", label: lang === "th" ? "กีฬา" : "Sports", icon: Trophy, href: "/games" },
          { id: "chat", label: lang === "th" ? "แชท" : "Chat", icon: MessageCircle, href: "/live" },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActiveTab = tab.active ?? (tab.href ? isActive(tab.href) : false);
          const content = (
            <span className={`flex flex-1 flex-col items-center justify-center gap-1 py-1 ${isActiveTab ? "text-[#2fdf7a]" : "text-white/40"}`}>
              <Icon className={`h-5 w-5 ${isActiveTab ? "text-[#2fdf7a]" : "text-white/40"}`} />
              <span className="text-[10px] font-semibold leading-none">{tab.label}</span>
            </span>
          );
          return tab.href ? (
            <Link key={tab.id} href={tab.href} className="flex flex-1 items-center justify-center hover:bg-white/[0.03]">
              {content}
            </Link>
          ) : (
            <button key={tab.id} onClick={tab.action} className="flex flex-1 items-center justify-center hover:bg-white/[0.03]">
              {content}
            </button>
          );
        })}
      </nav>
      {/* spacer for bottom bar */}
      <div className="h-[64px] shrink-0 lg:hidden" aria-hidden />
    </div>
  );
}
