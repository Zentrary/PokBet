"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  Banknote,
  BookOpen,
  ChevronDown,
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
  PanelLeftClose,
  PanelLeftOpen,
  Shield,
  Ticket,
  Trophy,
  UserRound,
  Volume2,
  VolumeX,
  Wallet,
  X,
  Zap,
  Gift,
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
import { SeasonalFx } from "@/components/seasonal-fx";
import { PointsGameExperience } from "@/components/points-game-experience";

const subscribeHydration = () => () => {};
const clientReady = () => true;
const serverReady = () => false;

/** One sidebar row. The icon always lives in the same 16px box, so icon-only (collapsed) rows stay
 *  on one vertical line no matter which glyph a row uses. */
function SideLink({
  href,
  active,
  collapsed,
  icon,
  label,
  labelClass = "",
}: {
  href: string;
  active: boolean;
  collapsed: boolean;
  icon: React.ReactNode;
  label: string;
  labelClass?: string;
}) {
  return (
    <Link
      href={href}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={`bc-sidebar-item ${active ? "active" : ""} ${collapsed ? "justify-center px-0" : ""}`}
    >
      <span className={`flex w-full items-center ${collapsed ? "justify-center" : "gap-2.5"}`}>
        <span className="flex h-4 w-4 shrink-0 items-center justify-center">{icon}</span>
        {!collapsed && <span className={`truncate ${labelClass}`}>{label}</span>}
      </span>
    </Link>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang } = useI18n();
  const { profile, balance, isStaff, signOut } = useAuth();
  const pathname = usePathname();
  const hydrated = useSyncExternalStore(subscribeHydration, clientReady, serverReady);
  const slotOwnsSound = hydrated && /^\/games\/(aztec|solara)(?:\/|$)/.test(pathname);
  const isAdmin = pathname.startsWith("/admin");
  // iPad/Safari kept the previous document scroll after a route change, so short pages opened on a
  // blank stretch. Reset only when the path actually changes.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    window.scrollTo(0, 0);
  }, [pathname]);
  const [open, setOpen] = useState(false);
  const [drawerScrollY, setDrawerScrollY] = useState<number | undefined>();
  const [casinoOpen, setCasinoOpen] = useState(true);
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
      <div className="min-h-screen bg-[#0e1116]">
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

  return (
    <div className="flex min-h-[100vh] min-h-[100dvh] flex-col bg-[#0e1116]">
      <a href="#main-content" className="sr-only z-[200] rounded-lg bg-[#33ff88] px-4 py-2 text-sm font-bold text-[#0a1a12] focus:not-sr-only focus:absolute focus:left-3 focus:top-3">
        {t("skip.main")}
      </a>
      {maintenance.active && (
        <div className="bg-amber-500 px-4 py-2 text-center text-xs font-semibold text-black">
          {maintenance.message || t("maintenance.default")}
        </div>
      )}

      {/* DESKTOP SIDEBAR — TCGBet style */}
      <aside
        className={`bc-sidebar ${sidebarCollapsed ? "bc-rail w-[64px]" : "w-[240px]"} fixed left-0 top-0 z-40 hidden h-[100dvh] flex-col transition-all duration-200 lg:flex`}
      >
        {/* The brand lives in the top bar (like bc.fun); this row only carries the collapse control. */}
        <div className={`flex h-[56px] shrink-0 items-center border-b border-white/[0.06] ${sidebarCollapsed ? "justify-center" : "justify-between px-3"}`}>
          {!sidebarCollapsed && (
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/25">Menu</span>
          )}
          <button
            onClick={() => setSidebarCollapsed((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-white/50 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
            aria-label={sidebarCollapsed ? "expand sidebar" : "collapse sidebar"}
            aria-expanded={!sidebarCollapsed}
            title={sidebarCollapsed ? (lang === "th" ? "ขยายเมนู" : "Expand menu") : lang === "th" ? "ย่อเมนู" : "Collapse menu"}
          >
            {sidebarCollapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden scroll-slim px-2 py-3">

          {/* Nav */}
          {/* Nav */}
          <nav className="space-y-1">
            {/* Casino */}
            <div>
              <button
                onClick={() => !sidebarCollapsed && setCasinoOpen((v) => !v)}
                className={`bc-sidebar-item ${sidebarCollapsed ? "justify-center px-0" : ""} ${isActive("/games") || isActive("/packs") || isActive("/lootbox") || isActive("/live") ? "active" : ""}`}
                title={sidebarCollapsed ? (lang === "th" ? "คาสิโน" : "Casino") : undefined}
                aria-label={sidebarCollapsed ? (lang === "th" ? "คาสิโน" : "Casino") : undefined}
                aria-expanded={sidebarCollapsed ? undefined : casinoOpen}
              >
                <span className={`flex w-full items-center ${sidebarCollapsed ? "justify-center" : "gap-2.5"}`}>
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center"><Dices className="h-4 w-4" /></span>
                  {!sidebarCollapsed && <span className="truncate">Casino</span>}
                  {!sidebarCollapsed && <ChevronDown className={`ml-auto h-3.5 w-3.5 shrink-0 opacity-60 transition-transform ${casinoOpen ? "rotate-180" : ""}`} />}
                </span>
              </button>
              {!sidebarCollapsed && casinoOpen && (
                <div className="ml-[19px] mt-1 space-y-0.5 border-l border-white/5 pl-2">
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

            <SideLink href="/lottery" collapsed={sidebarCollapsed} active={isActive("/lottery")} icon={<Ticket className="h-4 w-4" />} label={lang === "th" ? "ล็อตเตอรี่" : "Lottery"} />
            <SideLink href="/account/game-guide" collapsed={sidebarCollapsed} active={isActive("/account/game-guide")} icon={<BookOpen className="h-4 w-4" />} label={t("nav.game-guide")} />
            <SideLink href="/leaderboard" collapsed={sidebarCollapsed} active={isActive("/leaderboard")} icon={<Trophy className="h-4 w-4 text-[#f59e0b]" />} label={t("nav.leaderboard")} labelClass="text-[#f59e0b]" />
            <SideLink href="/account/pokedex" collapsed={sidebarCollapsed} active={isActive("/account/pokedex")} icon={<Layers className="h-4 w-4" />} label={t("pokedex.title")} />
            <SideLink href="/help" collapsed={sidebarCollapsed} active={isActive("/help")} icon={<HelpCircle className="h-4 w-4" />} label={lang === "th" ? "ช่วยเหลือ" : "Support"} />
            <SideLink href="/legal" collapsed={sidebarCollapsed} active={isActive("/legal")} icon={<Shield className="h-4 w-4" />} label={lang === "th" ? "ความโปร่งใส" : "Provably Fair"} />

            {isStaff && (
              <SideLink href="/admin" collapsed={sidebarCollapsed} active={isActive("/admin")} icon={<LayoutDashboard className="h-4 w-4" />} label={t("nav.admin")} />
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
            <div className="flex items-center gap-2 rounded-xl bg-[#1e232e] px-2.5 py-2">
              <Avatar src={profile.avatar_url} name={profile.display_name || profile.username} size={32} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-white">{profile.display_name || profile.username}</div>
                <div className="flex items-center gap-1 text-[11px] text-[#33ff88] font-mono">● {fmt(balance)} pts</div>
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* MAIN COLUMN */}
      <div className={`flex flex-1 flex-col transition-all duration-200 ${sidebarCollapsed ? "lg:ml-[64px]" : "lg:ml-[240px]"}`}>
        {/* TOP BAR */}
        <header className="bc-topbar sticky top-0 z-30 flex h-[56px] shrink-0 items-center gap-2 px-3 sm:px-4 lg:px-5">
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

          {/* Brand — always in the top bar, never inside the collapsible rail */}
          <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2" aria-label="TCGBet">
            {logoUrl && !logoBroken ? (
              <img
                src={logoUrl}
                alt="TCGBet"
                onError={() => setLogoBroken(true)}
                className="bc-logo-badge h-8 w-8 shrink-0 rounded-xl bg-white/5 object-contain"
              />
            ) : (
              <span className="bc-logo-badge grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#4dff9e] to-[#12c96c] text-[15px] font-black text-[#04150c]">
                T
              </span>
            )}
            <span className="bc-brand-mark hidden font-display text-[16px] font-extrabold tracking-tight min-[380px]:inline sm:text-[17px]">TCGBet</span>
          </Link>
          <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" aria-hidden />

          {/* Search removed — no global search backend */}
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            {profile && (
              <Link
                href="/account"
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-white sm:hidden"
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
                    className={`px-2.5 py-1.5 font-semibold uppercase ${lang === l ? "bg-white text-[#0e1116]" : "bg-[#1e2026] text-white/50 hover:text-white"}`}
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
                <Link href="/account" className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-bold text-white sm:flex hover:bg-white/10">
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
                  <Button size="sm" className="rounded-xl bg-[#33ff88] text-[#0a1a12] hover:bg-[#34f089]">
                    {t("nav.register")}
                  </Button>
                </Link>
              </div>
            )}

            {/* Mobile auth shortcut */}
            {!profile && (
              <Link href="/register" className="flex sm:hidden">
                <span className="inline-flex h-9 items-center justify-center rounded-xl bg-[#33ff88] px-4 text-sm font-bold text-[#0a1a12]">Sign Up</span>
              </Link>
            )}
          </div>
        </header>

        {/* Mobile drawer overlay */}
        {open && (
          <div id="mobile-drawer" role="dialog" aria-modal="true" aria-label="menu" className="fixed inset-0 z-[95] flex flex-col bg-[#0e1116] lg:hidden" onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest("a[href]")) {
              setBodyScrollRestoreY(0);
              setOpen(false);
            }
          }}>
            <div className="mx-auto flex h-[56px] w-full shrink-0 items-center gap-3 border-b border-white/10 px-4">
              <Link href="/" className="flex shrink-0 items-center gap-2" onClick={() => setOpen(false)}>
                {logoUrl && !logoBroken ? (
                  <img src={logoUrl} alt="TCGBet" onError={() => setLogoBroken(true)} className="h-8 w-8 shrink-0 rounded-lg object-contain bg-white/5" />
                ) : null}
                <span className="font-display text-lg font-extrabold tracking-tight text-white">TCG<span className="text-[#33ff88]">Bet</span></span>
              </Link>
              <button onClick={() => setOpen(false)} className="ml-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 text-white/70">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-24 pt-2">

              <div className="space-y-1">
                <button onClick={() => setCasinoOpen((v) => !v)} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-sm font-semibold text-white">
                  <span className="flex items-center gap-2"><Dices className="h-4 w-4 text-[#33ff88]" /> Casino</span>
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
                  { href: "/account/game-guide", label: t("nav.game-guide"), icon: BookOpen },
                  { href: "/lottery", label: lang === "th" ? "ล็อตเตอรี่" : "Lottery", icon: Ticket },
                  { href: "/leaderboard", label: t("nav.leaderboard"), icon: Trophy },
                  { href: "/help", label: "Support", icon: HelpCircle },
                  { href: "/legal", label: lang === "th" ? "ความโปร่งใส" : "Provably Fair", icon: Shield },
                ].map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className={`flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition ${
                      isActive(l.href)
                        ? "border-[#33ff88]/30 bg-[#33ff88]/12 text-[#8dffb8]"
                        : "border-white/[0.07] bg-white/[0.02] text-white/70 hover:border-white/15 hover:bg-white/[0.06] hover:text-white"
                    }`}
                  >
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
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#33ff88]"><Coins className="h-3.5 w-3.5" /> {fmt(balance)} pts</div>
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
                  <button key={l} onClick={() => setLang(l)} className={`flex-1 rounded-xl border py-2.5 text-sm font-bold uppercase ${lang === l ? "border-[#33ff88] bg-[#33ff88] text-[#0a1a12]" : "border-white/10 bg-white/5 text-white/50"}`}>{l}</button>
                ))}
              </div>
            </div>
          </div>
        )}

        <main id="main-content" className="flex-1">
          <PointsGameExperience>{children}</PointsGameExperience>
        </main>

        <footer className="mt-12 border-t border-white/[0.06] bg-[#0f1115]">
          <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 lg:px-6 md:grid-cols-4">
            <div className="col-span-2 md:col-span-1">
              <div className="flex items-center gap-2">
                {logoUrl && !logoBroken ? (
                  <img src={logoUrl} alt="TCGBet" onError={() => setLogoBroken(true)} className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/5" />
                ) : null}
                <span className="font-display text-lg font-extrabold text-white">TCG<span className="text-[#33ff88]">Bet</span></span>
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
                <li><Link href="/account/pokedex" className="hover:text-white">{t("pokedex.title")}</Link></li>
                <li><Link href="/account/game-guide" className="hover:text-white">{t("nav.game-guide")}</Link></li>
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
            TCGBet — pack opening platform · {lang === "th" ? "เล่นอย่างมีสติ 18+ เท่านั้น" : "Play responsibly · 18+ only"} · {t("footer.copy")}
          </div>
        </footer>
      </div>

      {/* MOBILE BOTTOM TAB BAR — TCGBet style */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex h-[64px] items-stretch border-t border-white/[0.06] bg-[#1e2026] pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="mobile navigation">
        {[
          { id: "menu", label: lang === "th" ? "เมนู" : "Menu", icon: Menu, action: () => { if (!open) setDrawerScrollY(window.scrollY); setOpen(true); }, active: open },
          { id: "packs", label: lang === "th" ? "ซอง" : "Packs", icon: Layers, href: "/packs" },
          { id: "casino", label: lang === "th" ? "คาสิโน" : "Casino", icon: Dices, href: "/games", active: isActive("/games") },
          { id: "lottery", label: lang === "th" ? "หวย" : "Lottery", icon: Ticket, href: "/lottery" },
          { id: "live", label: lang === "th" ? "ไลฟ์" : "Live", icon: Zap, href: "/live" },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActiveTab = tab.active ?? (tab.href ? isActive(tab.href) : false);
          const content = (
            <span className={`flex flex-1 flex-col items-center justify-center gap-1 py-1 ${isActiveTab ? "text-[#33ff88]" : "text-white/40"}`}>
              <Icon className={`h-5 w-5 ${isActiveTab ? "text-[#33ff88]" : "text-white/40"}`} />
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
      <SeasonalFx />
    </div>
  );
}
