import type { SupabaseClient } from "@supabase/supabase-js";

export class IdempotencyConflict extends Error {
  constructor() {
    super("IDEMPOTENCY_CONFLICT");
    this.name = "IdempotencyConflict";
  }
}
export class IdempotencyInFlight extends Error {
  constructor() {
    super("IDEMPOTENCY_IN_FLIGHT");
    this.name = "IdempotencyInFlight";
  }
}
export class IdempotencyCompletionUnknown extends Error {
  constructor() {
    super("IDEMPOTENCY_COMPLETION_UNKNOWN");
    this.name = "IdempotencyCompletionUnknown";
  }
}
const V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** @param {string|null} value Idempotency-Key header. @returns {string} Lowercase UUID v4; throws distinct missing/invalid request errors. */
export function requireIdempotencyKey(value: string | null): string {
  if (!value) throw new Error("missing_idempotency_key");
  if (!V4.test(value)) throw new Error("invalid_idempotency_key");
  return value.toLowerCase();
}

/** @param {unknown} input JSON request body. @returns {string} Stable JSON with recursively sorted object keys; rejects non-JSON, cycles and excessive nesting. */
export function canonicalRequest(input: unknown): string {
  const ancestors = new Set<object>();
  let nodes = 0;
  /** @param {unknown} value JSON subtree. @param {number} depth Nesting depth. @returns {string} Canonical encoded subtree. */
  const encode = (value: unknown, depth: number): string => {
    if (++nodes > 10000 || depth > 64) throw new Error("REQUEST_TOO_COMPLEX");
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "boolean"
    )
      return JSON.stringify(value);
    if (typeof value === "number" && Number.isFinite(value))
      return JSON.stringify(value);
    if (typeof value !== "object" || value === null || ancestors.has(value))
      throw new Error("INVALID_JSON_REQUEST");
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        if (
          Object.keys(value).length !== value.length ||
          Object.getOwnPropertySymbols(value).length ||
          !Array.from({ length: value.length }, (_, index) =>
            Object.hasOwn(value, index),
          ).every(Boolean)
        )
          throw new Error("INVALID_JSON_REQUEST");
        return `[${value.map((item) => encode(item, depth + 1)).join(",")}]`;
      }
      if (
        Object.getPrototypeOf(value) !== Object.prototype &&
        Object.getPrototypeOf(value) !== null
      )
        throw new Error("INVALID_JSON_REQUEST");
      if (Object.getOwnPropertySymbols(value).length)
        throw new Error("INVALID_JSON_REQUEST");
      const obj = value as Record<string, unknown>;
      return `{${Object.keys(obj)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${encode(obj[key], depth + 1)}`)
        .join(",")}}`;
    } finally {
      ancestors.delete(value);
    }
  };
  return encode(input, 0);
}

/** @param {unknown} input JSON request body. @returns {Promise<string>} SHA-256 hex of its canonical representation. */
export async function hashRequest(input: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(canonicalRequest(input));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** @param {unknown} value RPC data. @returns {boolean} Whether value is an object record, not an array/null. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export type IdempotencyAttempt = { storageKey: string; attemptId: string };

export type IdempotencyParams = {
  key: string;
  scope: string;
  requestBody: unknown;
  /** Required authenticated owner. Never accept it from the unauthenticated request body. */
  userId: string;
};

/**
 * @param {SupabaseClient} supabase Trusted server-only client.
 * @param {IdempotencyParams} params Owner-scoped UUID and JSON request.
 * @param {(attempt:IdempotencyAttempt)=>Promise<T>} handler Domain operation; financial writes MUST be one atomic, durable-idempotent PostgreSQL RPC.
 * @returns {Promise<{status:'fresh'|'replayed',result:T}>} Durable replay or one fresh handler result.
 * This coordinates requests; it cannot roll back arbitrary JS/external HTTP effects.
 * Financial RPCs must commit their outcome/journals AND tcg_idempotency_finish together.
 * A failed final response write is UNKNOWN, not a retryable failed handler.
 */
export async function withIdempotency<T>(
  supabase: SupabaseClient,
  params: IdempotencyParams,
  handler: (attempt: IdempotencyAttempt) => Promise<T>,
): Promise<{ status: "fresh"; result: T } | { status: "replayed"; result: T }> {
  const key = requireIdempotencyKey(params.key);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      params.userId,
    ) ||
    !params.scope ||
    params.scope.length > 100
  )
    throw new Error("INVALID_IDEMPOTENCY_SCOPE");
  const { data, error } = await supabase.rpc("tcg_idempotency_claim", {
    p_owner_id: params.userId,
    p_scope: params.scope,
    p_key: key,
    p_request_hash: await hashRequest(params.requestBody),
  });
  if (error) {
    if (error.message.includes("IDEMPOTENCY_CONFLICT"))
      throw new IdempotencyConflict();
    if (error.message.includes("IDEMPOTENCY_IN_FLIGHT"))
      throw new IdempotencyInFlight();
    throw new Error(error.message);
  }
  const claim: unknown = data;
  if (!isRecord(claim)) throw new Error("INVALID_IDEMPOTENCY_RESPONSE");
  // The cached response was produced by this scope's trusted handler, not by the caller.
  if (claim.status === "replayed" && "result" in claim)
    return { status: "replayed", result: claim.result as T };
  if (
    claim.status !== "fresh" ||
    typeof claim.attemptId !== "string" ||
    typeof claim.storageKey !== "string"
  )
    throw new Error("INVALID_IDEMPOTENCY_RESPONSE");
  const finishArgs = {
    p_storage_key: claim.storageKey,
    p_attempt_id: claim.attemptId,
  };
  let result: T;
  try {
    result = await handler({
      storageKey: claim.storageKey,
      attemptId: claim.attemptId,
    });
  } catch (handlerError) {
    try {
      await supabase.rpc("tcg_idempotency_finish", {
        ...finishArgs,
        p_response: null,
        p_failed: true,
      });
    } catch {
      /* Keep an abandoned attempt pending rather than masking the original error. */
    }
    throw handlerError;
  }
  // Validate JSON serialization before completing a durable response. Do NOT mark
  // failed here: a financial handler may have committed and its replay is authoritative.
  try {
    canonicalRequest(result);
    const completed = await supabase.rpc("tcg_idempotency_finish", {
      ...finishArgs,
      p_response: result,
      p_failed: false,
    });
    const payload: unknown = completed.data;
    if (completed.error || !isRecord(payload) || payload.ok !== true)
      throw new IdempotencyCompletionUnknown();
  } catch {
    throw new IdempotencyCompletionUnknown();
  }
  return { status: "fresh", result };
}
