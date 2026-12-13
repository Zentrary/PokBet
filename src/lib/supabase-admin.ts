import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { boundedSignal, SERVER_ROUTE_TIMEOUT_MS } from "@/lib/fetch-timeout";

const rawFetch = globalThis.fetch.bind(globalThis);

/**
 * Route handlers must answer even when the database will not: an unresponsive Supabase otherwise
 * keeps a request open until the platform kills it, so the caller sees a gateway error instead of
 * a readable failure. The deadline turns that into a normal rejected read.
 */
function boundedFetch(input: RequestInfo | URL, init?: RequestInit) {
  return rawFetch(input, {
    ...init,
    signal: boundedSignal(init?.signal, SERVER_ROUTE_TIMEOUT_MS),
  });
}

/**
 * Server-only Supabase client with the service role key.
 *
 * NEVER import this file from a client component. The service role bypasses
 * RLS; it is used only by route handlers after they authenticate the caller.
 */
let cached: SupabaseClient | null = null;

/** @returns {SupabaseClient} Server-only service client with an isolated, empty cookie adapter (never a user session). */
export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("MISSING_SUPABASE_SERVER_ENV");
  }

  if (!cached) {
    cached = createServerClient(url, key, {
      cookies: { getAll: () => [], setAll: () => {} },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: { fetch: boundedFetch },
    });
  }
  return cached;
}

/** @param {string} token Untrusted bearer token. @returns {Promise<string|null>} Server-verified authenticated user ID, or null. */
export async function userIdFromBearer(token: string): Promise<string | null> {
  if (!token) return null;
  const { data, error } = await getSupabaseAdmin().auth.getUser(token);
  if (error || !data.user) return null;
  return data.user.id;
}
