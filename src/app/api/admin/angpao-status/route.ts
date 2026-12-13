import { getSupabaseAdmin, userIdFromBearer } from "@/lib/supabase-admin";
import { resolveReceiverPhone } from "@/lib/truemoney";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * TrueMoney อั่งเปา — status for the back office.
 *
 * The owner asked for one place that answers "is the top-up working?" instead of reading env vars
 * and claim logs by hand. This returns three things that actually decide whether a voucher can be
 * redeemed:
 *   1. the server configuration (API URL reachable shape, API key present, receiver phone),
 *   2. whether the claim tables / RPCs exist,
 *   3. the last few claim attempts with their outcomes.
 * The voucher code itself is never returned — it is a bearer instrument.
 */

type ClaimRow = {
  id: string;
  status: string | null;
  amount_baht: number | string | null;
  created_at: string | null;
  completed_at: string | null;
  error_code: string | null;
};

function json(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request): Promise<Response> {
  const authorization = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization);
  const token = bearer?.[1]?.trim() ?? "";
  if (!token) return json({ ok: false, code: "AUTH_REQUIRED" }, 401);

  const userId = await userIdFromBearer(token);
  if (!userId) return json({ ok: false, code: "AUTH_REQUIRED" }, 401);

  let admin;
  try {
    admin = getSupabaseAdmin();
  } catch {
    return json({ ok: false, code: "SERVER_NOT_CONFIGURED" }, 500);
  }

  const { data: profile } = await admin.from("tcg_profiles").select("role").eq("id", userId).maybeSingle();
  if (!profile || (profile.role !== "admin" && profile.role !== "staff")) {
    return json({ ok: false, code: "FORBIDDEN" }, 403);
  }

  const baseUrl = process.env.TRUEMONEY_ANGPAO_API_URL?.trim() ?? "";
  const apiKey = process.env.TRUEMONEY_ANGPAO_API_KEY?.trim() ?? "";
  const fingerprintSecret = process.env.TRUEMONEY_FINGERPRINT_SECRET?.trim() ?? "";
  // The merchant wallet lives in Admin → Settings; the env value is only a fallback, exactly like
  // the redeem route reads it, so the panel can never say "ready" when a claim would be refused.
  const { data: phoneSetting } = await admin
    .from("tcg_settings")
    .select("value")
    .eq("key", "truemoney_receiver_phone")
    .maybeSingle();
  const phone = resolveReceiverPhone(phoneSetting?.value, process.env.TRUEMONEY_RECEIVER_PHONE) ?? "";

  let endpoint = "";
  let endpointValid = false;
  if (baseUrl) {
    try {
      const url = new URL(baseUrl);
      endpoint = `${url.protocol}//${url.host}/api`;
      endpointValid = url.protocol === "https:" || url.protocol === "http:";
    } catch {
      endpoint = "";
    }
  }

  const { data: claims, error: claimError } = await admin
    .from("tcg_angpao_claims")
    .select("id,status,amount_baht,created_at,completed_at,error_code")
    .order("created_at", { ascending: false })
    .limit(10);

  const rows = (claims ?? []) as ClaimRow[];
  const { count: total } = await admin
    .from("tcg_angpao_claims")
    .select("id", { count: "exact", head: true });

  const settingsReady = phone.length > 0;
  // Mirrors the redeem route's own gate (valid endpoint shape + a real API key + a merchant wallet).
  const ready = endpointValid && apiKey.length >= 32 && settingsReady && !claimError;

  return json({
    ok: true,
    ready,
    config: {
      endpoint,
      baseUrlSet: baseUrl.length > 0,
      endpointValid,
      apiKeySet: apiKey.length > 0,
      fingerprintSecretSet: fingerprintSecret.length > 0,
      receiverPhone: settingsReady ? phone.replace(/^(\d{3})\d{5}(\d)/, "$1•••••$2") : "",
      settingsReady,
    },
    claims: {
      tableReady: !claimError,
      total: total ?? rows.length,
      recent: rows.map((row) => ({
        id: row.id,
        status: row.status,
        amount: row.amount_baht === null ? null : Number(row.amount_baht),
        created_at: row.created_at,
        completed_at: row.completed_at,
        error_code: row.error_code,
      })),
    },
    checkedAt: new Date().toISOString(),
  });
}
