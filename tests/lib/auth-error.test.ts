import { describe, expect, it } from "vitest";
import { classifyAuthFailure, signInFailureMessageTh } from "@/lib/auth-error";

describe("auth failure copy", () => {
  it("separates a wrong password from a database that is down", () => {
    const wrong = { code: "invalid_credentials", message: "Invalid login credentials", status: 400 };
    expect(classifyAuthFailure(wrong)).toBe("bad-credentials");
    expect(signInFailureMessageTh(wrong)).toContain("อีเมลหรือรหัสผ่านไม่ถูกต้อง");

    const down = { message: "Failed to fetch" };
    expect(classifyAuthFailure(down)).toBe("network");
    expect(signInFailureMessageTh(down)).toContain("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
  });

  it("names the timeout, the unconfirmed inbox and the rate limit", () => {
    expect(classifyAuthFailure({ message: "TIMEOUT" })).toBe("timeout");
    expect(classifyAuthFailure({ message: "AbortError: signal is aborted" })).toBe("network");
    expect(classifyAuthFailure({ code: "email_not_confirmed", status: 400 })).toBe("unconfirmed");
    expect(classifyAuthFailure({ message: "Too many requests", status: 429 })).toBe("rate-limited");
    expect(classifyAuthFailure({ message: "unexpected_failure", status: 500 })).toBe("server");
  });

  it("never claims the password was wrong when the server is the thing that broke", () => {
    // The copy that shipped before this test said "อีเมลหรือรหัสผ่านไม่ถูกต้อง" for every failure.
    const outage = { status: 503, message: "Service Unavailable" };
    expect(signInFailureMessageTh(outage)).not.toContain("อีเมล");
    expect(classifyAuthFailure(null)).toBe("unknown");
    expect(signInFailureMessageTh(null)).toContain("ลองใหม่อีกครั้ง");
  });
});
