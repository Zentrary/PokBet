"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Beaker,
  Boxes,
  Banknote,
  CreditCard,
  Database,
  Gamepad2,
  Gauge,
  Home,
  Menu,
  X,
  Package,
  Receipt,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Truck,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/providers";
import { useI18n } from "@/lib/i18n";
import { Card, setBodyScrollRestoreY, useBodyScrollLock } from "@/components/ui";

const items = [
  { href: "/admin", icon: BarChart3, key: "admin.dash" },
  { href: "/admin/topups", icon: Receipt, key: "admin.topups" },
  { href: "/admin/withdrawals", icon: Banknote, key: "admin.withdrawals" },
  { href: "/admin/packs", icon: Package, key: "admin.packs" },
  { href: "/admin/prices", icon: CreditCard, key: "admin.prices" },
  { href: "/admin/cards", icon: CreditCard, key: "admin.cards" },
  { href: "/admin/rates", icon: Gauge, key: "admin.rates" },
  { href: "/admin/codes", icon: Ticket, key: "admin.codes" },
  { href: "/admin/shipping", icon: Truck, key: "admin.shipping" },
  { href: "/admin/users", icon: Users, key: "admin.users" },
  { href: "/admin/sync", icon: Database, key: "admin.sync" },
  { href: "/admin/lottery", icon: Ticket, key: "admin.lottery" },
  { href: "/admin/games", icon: Gamepad2, key: "admin.games" },
  { href: "/admin/audit", icon: ShieldCheck, key: "admin.audit" },
  { href: "/admin/lab", icon: Beaker, key: "admin.lab" },
  // The system-status page lived in the public footer; it belongs behind the backoffice.
  { href: "/status", icon: Activity, key: "admin.status" },
  { href: "/admin/lootbox", icon: Boxes, key: "nav.lootbox" },
] as const;

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { isStaff, loading } = useAuth();
  const { t, lang } = useI18n();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDialogElement>(null);
  useBodyScrollLock(menuOpen);
  // iPad: the drawer locks the document while it is open, and the lock used to restore the OLD
  // scroll offset after the route changed — which dropped the admin on a blank part of a shorter
  // page. Every admin navigation now starts the new page at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    if (menuOpen && !menu.current?.open) menu.current?.showModal();
    if (!menuOpen && menu.current?.open) menu.current.close();
  }, [menuOpen]);
  const allItems = [
    ...items,
    { href: "/admin/settings", icon: Settings, key: "admin.settings" as const },
  ];
  const current = allItems.find(
    (i) =>
      pathname === i.href ||
      (i.href !== "/admin" && pathname.startsWith(`${i.href}/`)),
  );
  const navigation = (mobile = false) => (
    <nav aria-label={lang === "th" ? "เมนูหลังบ้าน" : "Backoffice navigation"}>
      {allItems.map((i) => {
        const active =
          pathname === i.href ||
          (i.href !== "/admin" && pathname.startsWith(`${i.href}/`));
        return (
          <Link
            key={i.href}
            href={i.href}
            title={t(i.key)}
            onClick={() => {
              if (mobile) {
                setBodyScrollRestoreY(0);
                setMenuOpen(false);
              }
            }}
            aria-current={active ? "page" : undefined}
            className={`bc-admin-nav-item ${active ? "font-semibold" : ""}`}
          >
            <i.icon className="h-[18px] w-[18px] shrink-0" />
            <span className="bc-admin-label truncate">{t(i.key)}</span>
          </Link>
        );
      })}
    </nav>
  );

  if (loading)
    return (
      <div className="p-10 text-sm text-white/40">{t("common.loading")}</div>
    );

  if (!isStaff)
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-red-400/60" />
        <h1 className="mt-3 font-display text-xl font-bold">
          {lang === "th" ? "ไม่มีสิทธิ์เข้าถึง" : "Access denied"}
        </h1>
        <p className="mt-2 text-sm text-white/45">
          {lang === "th"
            ? "หน้านี้สำหรับแอดมินเท่านั้น กรุณาเข้าสู่ระบบด้วยบัญชีแอดมิน"
            : "Admin only. Sign in with an admin account."}
        </p>
        <Link
          href="/login"
          className="mt-4 inline-block text-sm text-violet-300 underline"
        >
          {t("nav.login")}
        </Link>
      </div>
    );

  return (
    <div className="mx-auto flex max-w-7xl gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <aside className="hidden w-52 shrink-0 lg:block">
        <Card className="sticky top-4 max-h-[calc(100svh-2rem)] overflow-y-auto overscroll-contain scroll-slim p-2 [touch-action:pan-y]">
          <Link href="/" className="mb-2 flex items-center gap-2 rounded-xl bg-[#33ff88]/10 border border-[#33ff88]/20 px-3 py-2.5 text-xs font-bold text-[#33ff88] hover:bg-[#33ff88]/15 transition">
            <ArrowLeft className="h-3.5 w-3.5" /> {lang === "th" ? "กลับหน้าเว็บ" : "Back to site"} <Home className="ml-auto h-3.5 w-3.5 opacity-60" />
          </Link>
          <div className="px-3 py-2 text-[11px] uppercase tracking-widest text-white/35">
            {lang === "th" ? "หลังบ้าน" : "Backoffice"}
          </div>
          {navigation()}
        </Card>
      </aside>
      <div className="min-w-0 flex-1 pb-10">
        {/* Admin routes bypass the storefront header, so this bar sticks to the viewport edge. */}
        <div className="sticky top-0 z-20 -mx-4 mb-5 flex items-center gap-3 border-b border-white/10 bg-[#0e1116]/95 px-4 py-3 backdrop-blur-sm md:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={
              lang === "th" ? "เปิดเมนูหลังบ้าน" : "Open backoffice menu"
            }
            aria-expanded={menuOpen}
            aria-controls="admin-mobile-nav"
            className="flex min-h-11 items-center gap-2 rounded-lg border border-white/20 px-3 text-sm"
          >
            <Menu size={18} />
            {lang === "th" ? "เมนูหลังบ้าน" : "Backoffice menu"}
          </button>
          <span className="truncate text-sm text-white/60">
            {current ? t(current.key) : ""}
          </span>
          <Link href="/" className="ml-auto flex items-center gap-1.5 rounded-lg border border-[#33ff88]/20 bg-[#33ff88]/10 px-2.5 py-1.5 text-xs font-bold text-[#33ff88]">
            <ArrowLeft className="h-3 w-3" /> {lang === "th" ? "หน้าหลัก" : "Home"}
          </Link>
        </div>
        <dialog
          id="admin-mobile-nav"
          ref={menu}
          onCancel={() => setMenuOpen(false)}
          onClick={(e) => {
            if (e.target === e.currentTarget) setMenuOpen(false);
          }}
          aria-labelledby="admin-nav-title"
          className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-[min(20rem,90vw)] max-w-none overscroll-contain border-r border-white/15 bg-[#17140f] p-0 text-white shadow-2xl backdrop:bg-black/65"
        >
          <div className="flex h-full flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
            <header className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <h2 id="admin-nav-title" className="font-bold">
                {lang === "th" ? "เมนูหลังบ้าน" : "Backoffice menu"}
              </h2>
              <button
                type="button"
                aria-label={
                  lang === "th" ? "ปิดเมนูหลังบ้าน" : "Close backoffice menu"
                }
                onClick={() => setMenuOpen(false)}
                className="grid h-11 w-11 place-items-center"
              >
                <X size={22} />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
              {navigation(true)}
              <div className="mt-4 border-t border-white/10 pt-3">
                <Link href="/" onClick={() => setMenuOpen(false)} className="flex items-center gap-2 rounded-xl bg-[#33ff88]/10 border border-[#33ff88]/20 px-3 py-2.5 text-sm font-bold text-[#33ff88]">
                  <ArrowLeft className="h-4 w-4" /> {lang === "th" ? "กลับหน้าเว็บ" : "Back to site"}
                </Link>
              </div>
            </div>
          </div>
        </dialog>
        {children}
      </div>
    </div>
  );
}
