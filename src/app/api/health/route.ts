import { SERVER_READ_TIMEOUT_MS, timeoutSignal } from "@/lib/fetch-timeout";

export const dynamic = "force-dynamic";

/**
 * Cheap "is the database answering" probe.
 *
 * Used by the banner that tells a player the site is having an outage rather than letting them
 * conclude their account is broken. It reads the smallest public RPC, not a table, and gives up in
 * a few seconds so the probe itself can never be the thing that hangs.
 */
const PROBE_TIMEOUT_MS = Math.min(SERVER_READ_TIMEOUT_MS, 4_000);

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return Response.json({ ok: false, reason: "missing-env" }, { headers: { "cache-control": "no-store" } });
  }

  const started = Date.now();
  try {
    const res = await fetch(`${url}/rest/v1/rpc/tcg_public_stats`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: timeoutSignal(PROBE_TIMEOUT_MS),
    });
    const body = res.ok ? ((await res.json()) as { cards?: number }) : null;
    // A database that answers with zero cards is as broken as one that does not answer.
    const ok = Boolean(body && Number(body.cards ?? 0) > 0);
    return Response.json(
      { ok, reason: ok ? null : `db ${res.status}`, ms: Date.now() - started },
      { headers: { "cache-control": "no-store" } },
    );
  } catch (error) {
    return Response.json(
      { ok: false, reason: (error as Error).message, ms: Date.now() - started },
      { headers: { "cache-control": "no-store" } },
    );
  }
}
