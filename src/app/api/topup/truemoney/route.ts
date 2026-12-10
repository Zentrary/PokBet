import { getSupabaseAdmin, userIdFromBearer } from "@/lib/supabase-admin";
import { normalizeVoucher, angpaoApiEndpoint, resolveReceiverPhone } from "@/lib/truemoney";
import { settleTrueMoneyTopup } from "@/lib/truemoney-topup-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const authorization = request.headers.get("authorization") ?? "";
    const bearer = /^Bearer\s+(.+)$/i.exec(authorization);
    const token = bearer?.[1]?.trim() ?? "";
    if (!token || token.length > 8192) {
      return json({ ok: false, code: "AUTH_REQUIRED", message: "กรุณาเข้าสู่ระบบ" }, 401);
    }

    const userId = await userIdFromBearer(token);
    if (!userId) {
      return json({ ok: false, code: "AUTH_REQUIRED", message: "กรุณาเข้าสู่ระบบ" }, 401);
    }

    const raw = await request.text();
    if (raw.length > 4096) {
      return json({ ok: false, code: "PAYLOAD_TOO_LARGE", message: "ข้อมูลมีขนาดใหญ่เกินไป" }, 413);
    }

    let body: unknown;
    try {
      body = raw ? JSON.parse(raw) : null;
    } catch {
      return json({ ok: false, code: "INVALID_JSON", message: "รูปแบบข้อมูลไม่ถูกต้อง" }, 400);
    }

    const voucher = normalizeVoucher(
      body && typeof body === "object" ? (body as { voucher?: unknown }).voucher : null,
    );
    if (!voucher) {
      return json(
        {
          ok: false,
          code: "INVALID_VOUCHER",
          message: "กรุณาวางลิงก์ซองจาก gift.truemoney.com หรือโค้ดซองที่ถูกต้อง",
        },
        400,
      );
    }

    const baseUrl = process.env.TRUEMONEY_ANGPAO_API_URL?.trim() ?? "";
    const apiKey = process.env.TRUEMONEY_ANGPAO_API_KEY?.trim() ?? "";
    if (!angpaoApiEndpoint(baseUrl) || apiKey.length < 32) {
      return json(
        {
          ok: false,
          code: "TOPUP_NOT_CONFIGURED",
          message: "ระบบเติมเงิน TrueMoney ยังไม่พร้อมใช้งาน",
        },
        503,
      );
    }

    const admin = getSupabaseAdmin();
    // The merchant wallet is editable in Admin → Settings. The env value is
    // only a deployment fallback and is never exposed to browser code.
    const { data: phoneSetting } = await admin
      .from("tcg_settings")
      .select("value")
      .eq("key", "truemoney_receiver_phone")
      .maybeSingle();
    const phone = resolveReceiverPhone(
      phoneSetting?.value,
      process.env.TRUEMONEY_RECEIVER_PHONE,
    );
    if (!phone) {
      return json(
        {
          ok: false,
          code: "TOPUP_NOT_CONFIGURED",
          message: "ยังไม่ได้ตั้งเบอร์รับเงิน TrueMoney ในหลังบ้าน",
        },
        503,
      );
    }

    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
    const configuredSecret = process.env.TRUEMONEY_VOUCHER_SECRET?.trim() ?? "";
    const fingerprintSecret = configuredSecret.length >= 16 ? configuredSecret : serviceKey;

    // One protocol is selected inside settleTrueMoneyTopup BEFORE any money
    // operation. The Idempotency-Key header is honored only when the server
    // opt-in (TOPUP_IDEMPOTENCY_V2_ENABLED) is set; otherwise the existing
    // voucher-claim state machine runs unchanged.
    const outcome = await settleTrueMoneyTopup({
      admin,
      userId,
      voucher,
      idempotencyKey: request.headers.get("Idempotency-Key"),
      baseUrl,
      apiKey,
      phone,
      fingerprintSecret,
    });
    return json(outcome.body, outcome.status);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message === "missing_idempotency_key" || message === "invalid_idempotency_key") {
      return json(
        {
          ok: false,
          code: message === "missing_idempotency_key"
            ? "IDEMPOTENCY_KEY_REQUIRED"
            : "IDEMPOTENCY_KEY_INVALID",
          message:
            message === "missing_idempotency_key"
              ? "คำขอต้องระบุ Idempotency-Key (UUID v4)"
              : "Idempotency-Key ไม่ถูกต้อง (ต้องเป็น UUID v4)",
        },
        400,
      );
    }
    // No financial claim has started at this point; sanitize the log.
    console.error("truemoney_topup_error", {
      stage: "route",
      category: "dependency_or_settlement",
    });
    return json(
      { ok: false, code: "INTERNAL_ERROR", message: "ระบบเติมเงินขัดข้องชั่วคราว" },
      500,
    );
  }
}
