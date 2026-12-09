import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { initialState, type GameState, type Round } from "./types";
type Session = {
  seq: number;
  expires: number;
  replies: Map<string, { fingerprint: string; reply: ServerReply }>;
};
export type ServerReply = Round & {
  token: string;
  mode: "demo" | "real";
  leaderboard: { name: string; score: number }[];
};
type Runtime = {
  secret: Buffer;
  sessions: Map<string, Session>;
  scores: Map<string, number>;
  day: string;
  network: number;
  progressive: number;
};
const globalRuntime = globalThis as typeof globalThis & {
  aztecGoldRuntime?: Runtime;
};
const configured = process.env.AZTEC_GOLD_SESSION_SECRET;
const runtime = (globalRuntime.aztecGoldRuntime ??= {
  secret:
    configured && configured.length >= 32
      ? Buffer.from(configured)
      : randomBytes(32),
  sessions: new Map(),
  scores: new Map(),
  day: "",
  network: 5000,
  progressive: 1000,
});
/** requestId is the client seed; the server salt never leaves this module.
 * Domain separation isolates users and demo sessions. Rejection-free 32-bit
 * uniforms are derived from successive HMAC blocks, not Math.random(). */
export function roundRandom(requestId: string, owner: string) {
  let counter = 0;
  return () =>
    createHmac("sha256", runtime.secret)
      .update(`aztec-gold:rng:v1:${owner}:${requestId}:${counter++}`)
      .digest()
      .readUInt32BE(0) / 0x100000000;
}
function mac(payload: string) {
  return createHmac("sha256", runtime.secret)
    .update(payload)
    .digest("base64url");
}
export function signState(id: string, state: GameState) {
  const payload = Buffer.from(
    JSON.stringify({ id, state, expires: Date.now() + 86400000 }),
  ).toString("base64url");
  return `${payload}.${mac(payload)}`;
}
export function demoSession(
  token?: string,
  requestId?: string,
): { id: string; state: GameState; session: Session } {
  if (!token) {
    for (const [id, s] of runtime.sessions)
      if (s.expires < Date.now()) runtime.sessions.delete(id);
    if (runtime.sessions.size >= 1000)
      throw Error("Demo server is busy; retry later");
    const id = requestId
        ? mac(requestId).slice(0, 32)
        : randomBytes(16).toString("hex"),
      session = runtime.sessions.get(id) ?? {
        seq: 0,
        expires: Date.now() + 86400000,
        replies: new Map(),
      };
    runtime.sessions.set(id, session);
    return { id, state: initialState(), session };
  }
  if (token.length > 100000) throw Error("Invalid demo session");
  const [payload, signature] = token.split(".");
  const expected = mac(payload || "");
  if (
    !signature ||
    signature.length !== expected.length ||
    !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
  )
    throw Error("Demo session expired; reset demo");
  const value = JSON.parse(Buffer.from(payload, "base64url").toString());
  const session = runtime.sessions.get(value.id);
  if (!session || value.expires < Date.now())
    throw Error("Demo session expired; reset demo");
  return { id: value.id, state: value.state, session };
}
export function sharedMeters() {
  const day = new Date().toISOString().slice(0, 10);
  if (runtime.day !== day) {
    runtime.day = day;
    runtime.scores.clear();
  }
  return { network: runtime.network, jackpot: runtime.progressive };
}
export function recordDemo(id: string, state: GameState) {
  runtime.network = state.network;
  runtime.progressive = state.jackpot;
  runtime.scores.set(id, state.tournament.points);
  return leaderboard();
}
export function leaderboard() {
  return [...runtime.scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([id, score]) => ({ name: `Explorer ${id.slice(0, 6)}`, score }));
}
const limits = new Map<string, { count: number; until: number }>();
export function checkRate(ip: string) {
  const now = Date.now();
  if (limits.size > 5000)
    for (const [k, v] of limits) if (v.until < now) limits.delete(k);
  const entry = limits.get(ip);
  if (!entry || entry.until < now) {
    limits.set(ip, { count: 1, until: now + 60000 });
    return true;
  }
  return ++entry.count <= 120;
}
