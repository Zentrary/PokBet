"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import { useToast } from "@/components/providers";
import { Button, Input } from "@/components/ui";
import { AuthShell } from "@/components/auth-shell";
import { signInFailureMessage } from "@/lib/auth-error";
import { withTimeout } from "@/lib/with-timeout";

/**
 * Longer than a healthy sign-in (a few hundred ms) and shorter than a player's patience. A hung
 * request is what turned an outage into a button that never finished loading.
 */
const SIGN_IN_DEADLINE_MS = 20_000;

export function LoginView() {
  const { t, lang } = useI18n();
  const { push } = useToast();
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const { error } = await withTimeout(
        supabase.auth.signInWithPassword({
          email: identifier.trim(),
          password,
        }),
        SIGN_IN_DEADLINE_MS,
      );
      if (error) throw error;
    } catch (error) {
      // Say which failure it actually was: "wrong password" for a database that is down sends
      // people into a retry loop that ends in a lockout.
      push(
        signInFailureMessage(error as { message?: string; code?: string; status?: number }, lang === "th"),
        "error",
      );
      return;
    } finally {
      setBusy(false);
    }
    push(lang === "th" ? "เข้าสู่ระบบสำเร็จ" : "Signed in", "success");
    router.push("/");
  };

  return (
    <AuthShell
      title={t("nav.login")}
      subtitle={lang === "th" ? "เข้าสู่ระบบเพื่อจัดการคลังการ์ดและกระเป๋าของคุณ" : "Sign in to your vault and wallet"}
      footnote={
        lang === "th"
          ? "เพื่อความเป็นส่วนตัว กรุณาเข้าสู่ระบบด้วยอีเมล หากมีปัญหาติดต่อ support@tcg.bet"
          : "For your privacy, sign in with your email. Need help? Contact support@tcg.bet"
      }
    >
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label
              htmlFor="login-email"
              className="mb-1 block text-xs text-white/50"
            >
              {lang === "th" ? "อีเมล" : "Email"}
            </label>
            <Input
              id="login-email"
              type="email"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@email.com"
              autoComplete="email"
            />
          </div>
          <div>
            <label
              htmlFor="login-password"
              className="mb-1 block text-xs text-white/50"
            >
              {t("auth.password")}
            </label>
            <Input
              id="login-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </div>
          <Button type="submit" className="w-full" loading={busy}>
            {t("auth.login")}
          </Button>
        </form>
        <div className="mt-4 text-center text-xs text-white/40">
          {t("auth.none")}{" "}
          <Link
            href="/register"
            className="text-gold hover:text-[#34f089] underline"
          >
            {t("nav.register")}
          </Link>
        </div>
    </AuthShell>
  );
}
