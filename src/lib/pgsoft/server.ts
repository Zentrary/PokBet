/**
 * PG Soft bridge — server-only helpers: launch URL construction exactly as
 * documented in the PGSoft Integration Guide (Seamless Mode, URL scheme):
 *
 *   {PgSoftPublicDomain}/{GameId}/?btt={launch_mode}&ot={operator_token}
 *     &ops={session_guid}&l={language}&te={seconds}&ri={seconds}
 *
 * and constant-time verification of the operator_token/secret_key pair that
 * the provider sends on every VerifySession / wallet callback. Secrets come
 * from server env only and never reach the client.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { PgsoftMode } from "./types";

export const pgsoftEnv = () => ({
  operatorToken: process.env.PGSOFT_OPERATOR_TOKEN ?? "",
  secretKey: process.env.PGSOFT_SECRET_KEY ?? "",
  publicDomain: (process.env.PGSOFT_PUBLIC_DOMAIN ?? "").replace(/\/+$/, ""),
  bttReal: process.env.PGSOFT_BTT_REAL ?? "1",
  bttDemo: process.env.PGSOFT_BTT_DEMO ?? "2",
});

export const pgsoftLiveConfigured = () => {
  const env = pgsoftEnv();
  return Boolean(env.operatorToken && env.secretKey && env.publicDomain);
};

/** Build the provider launch URL for one player session (documented shape). */
export function buildPgsoftLaunchUrl(params: {
  gameId: string;
  mode: PgsoftMode;
  playerSession: string;
  language?: string;
  realityCheckSeconds?: number;
}): string {
  const env = pgsoftEnv();
  if (!env.publicDomain || !env.operatorToken)
    throw new Error("PGSOFT_NOT_CONFIGURED");
  const search = new URLSearchParams({
    btt: params.mode === "real" ? env.bttReal : env.bttDemo,
    ot: env.operatorToken,
    ops: params.playerSession,
    l: params.language ?? "en",
  });
  if (params.realityCheckSeconds)
    search.set("te", String(params.realityCheckSeconds));
  return `${env.publicDomain}/${encodeURIComponent(params.gameId)}/?${search.toString()}`;
}

/** Web-lobby variant ({PgSoftPublicDomain}/web-lobby/games). */
export function buildPgsoftWebLobbyUrl(playerSession: string, language = "en"): string {
  const env = pgsoftEnv();
  if (!env.publicDomain || !env.operatorToken)
    throw new Error("PGSOFT_NOT_CONFIGURED");
  const search = new URLSearchParams({
    ot: env.operatorToken,
    ops: playerSession,
    l: language,
  });
  return `${env.publicDomain}/web-lobby/games?${search.toString()}`;
}

/**
 * Verify the shared credentials on a provider callback body. The provider
 * sends operator_token and secret_key as form fields (Integration Guide,
 * Operator Provided API). Compared in constant time.
 */
export function verifyProviderCredentials(body: {
  operator_token?: string;
  secret_key?: string;
}): boolean {
  const env = pgsoftEnv();
  if (!env.operatorToken || !env.secretKey) return false;
  return (
    safeEqual(body.operator_token ?? "", env.operatorToken) &&
    safeEqual(body.secret_key ?? "", env.secretKey)
  );
}

/** Optional HMAC-SHA256 body signature (X-PG-Signature) for aggregators. */
export function verifyBodyHmac(rawBody: string, signature: string): boolean {
  const env = pgsoftEnv();
  if (!env.secretKey || !signature) return false;
  const expected = createHmac("sha256", env.secretKey).update(rawBody).digest("hex");
  return safeEqual(signature, expected);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a.padEnd(64, "\0"));
  const right = Buffer.from(b.padEnd(64, "\0"));
  return timingSafeEqual(left, right) && a.length === b.length;
}

/** Canonical JSON responses in the provider's errorcode style. */
export const providerOk = (extra: Record<string, unknown> = {}) => ({
  errorcode: 0,
  ...extra,
});
export const providerError = (errorcode: number, message: string) => ({
  errorcode,
  message,
});

/** Sandbox mock game URL (same-origin page that speaks the wallet contract). */
export function sandboxGameUrl(params: {
  gameId: string;
  mode: PgsoftMode;
  playerSession: string;
}): string {
  const search = new URLSearchParams({
    game: params.gameId,
    mode: params.mode,
    session: params.playerSession,
  });
  return `/api/games/pgsoft/mock/game?${search.toString()}`;
}
