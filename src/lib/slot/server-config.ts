import "server-only";
import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_OPERATOR,
  parseOperator,
  type OperatorConfig,
} from "./operator-config";
export function slotDatabase(service = false) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = service
    ? process.env.SUPABASE_SERVICE_ROLE_KEY
    : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw Error("WALLET_SERVICE_UNAVAILABLE");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
type ReadResult = { config: OperatorConfig; available: boolean };
let cached: { result: ReadResult; until: number } | undefined;
let inFlight: Promise<ReadResult> | undefined;
export async function readOperator(): Promise<ReadResult> {
  if (cached && cached.until > Date.now())
    return structuredClone(cached.result);
  if (inFlight) return structuredClone(await inFlight);
  inFlight = (async () => {
    let result: ReadResult;
    try {
      const { data, error } = await slotDatabase()
        .from("tcg_aztec_gold_config")
        .select("revision,enabled,settings")
        .eq("id", true)
        .abortSignal(AbortSignal.timeout(2500))
        .single();
      if (error) throw error;
      result = { config: parseOperator(data), available: true };
    } catch {
      // Missing migration/network must never enable points play. Bound the wait for demo.
      result = { config: structuredClone(DEFAULT_OPERATOR), available: false };
    }
    // The settlement RPC rechecks enabled/revision under a DB lock; this tiny cache
    // cannot authorize a stale debit. Back off longer only when points play is closed.
    cached = { result, until: Date.now() + (result.available ? 1000 : 15000) };
    return result;
  })();
  try {
    return structuredClone(await inFlight);
  } finally {
    inFlight = undefined;
  }
}
