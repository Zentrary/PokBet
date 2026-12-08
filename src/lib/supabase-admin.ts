import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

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
