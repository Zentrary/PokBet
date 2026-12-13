/**
 * One place that turns a failed sign-in into a sentence a player can act on.
 *
 * The old code collapsed every failure — wrong password, unconfirmed email, rate limit, and a
 * database that was simply not answering — into "อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือไม่สามารถเข้าสู่ระบบได้".
 * That reads as "you typed it wrong" even when the server is the broken part, which is exactly the
 * wrong advice to give during an outage: people retype a correct password until they get locked out.
 */

export type AuthFailureShape = {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
} | null | undefined;

const NETWORK = /failed to fetch|fetch failed|networkerror|network error|load failed|econnrefused|enotfound|etimedout|econnreset|aborted|timeout|timed out/i;

export type AuthFailureKind =
  | "timeout"
  | "network"
  | "bad-credentials"
  | "unconfirmed"
  | "rate-limited"
  | "server"
  | "unknown";

export function classifyAuthFailure(error: AuthFailureShape): AuthFailureKind {
  if (!error) return "unknown";
  const text = `${error.code ?? ""} ${error.message ?? ""} ${error.name ?? ""}`;
  const status = Number(error.status ?? 0);

  if (/^TIMEOUT$/.test(error.message ?? "") || error.name === "TimeoutError") return "timeout";
  if (NETWORK.test(text)) return "network";
  if (error.code === "invalid_credentials" || /invalid login credentials/i.test(text))
    return "bad-credentials";
  if (error.code === "email_not_confirmed" || /email not confirmed/i.test(text)) return "unconfirmed";
  if (status === 429 || /rate.?limit|over_request|too many requests/i.test(text)) return "rate-limited";
  if (status >= 500 || /unexpected_failure|database error|service unavailable/i.test(text))
    return "server";
  return "unknown";
}

/** Thai by default; `th = false` returns the English copy used by the language switch. */
export function signInFailureMessage(error: AuthFailureShape, th = true): string {
  switch (classifyAuthFailure(error)) {
    case "timeout":
    case "network":
      return th
        ? "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง"
        : "Cannot reach the server. Please try again.";
    case "bad-credentials":
      return th ? "อีเมลหรือรหัสผ่านไม่ถูกต้อง" : "Wrong email or password.";
    case "unconfirmed":
      return th
        ? "อีเมลนี้ยังไม่ได้ยืนยัน กรุณาตรวจสอบอีเมลยืนยัน"
        : "This email is not confirmed yet. Check your inbox.";
    case "rate-limited":
      return th
        ? "พยายามเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่"
        : "Too many attempts. Please wait a moment and try again.";
    case "server":
      return th
        ? "เซิร์ฟเวอร์ขัดข้องชั่วคราว ลองใหม่อีกครั้ง"
        : "The server is temporarily unavailable. Please try again.";
    default:
      return th
        ? "เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง"
        : "Sign-in failed. Please try again.";
  }
}

/** Thai-only shorthand for call sites that have already decided the language. */
export function signInFailureMessageTh(error: AuthFailureShape): string {
  return signInFailureMessage(error, true);
}
