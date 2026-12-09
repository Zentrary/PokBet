import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { playRound } from "@/lib/slot/engine";
import {
  initialState,
  type Request,
  type Round,
  type GameState,
} from "@/lib/slot/types";
import {
  checkOperatorBet,
  featureActive,
  realRelease,
} from "@/lib/slot/operator-config";
import { readOperator, slotDatabase } from "@/lib/slot/server-config";
import { slotsRealPlayOpen as readSlotsRealPlayGate } from "@/lib/slot/real-play-gate";
import {
  checkRate,
  demoSession,
  leaderboard,
  recordDemo,
  roundRandom,
  sharedMeters,
  signState,
} from "@/lib/slot/server-session";

/** Re-exported for the route: identical fail-safe semantics as every other slot. */
const slotsRealPlayOpen = (db: ReturnType<typeof slotDatabase>) =>
  readSlotsRealPlayGate(db as never);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const actions = [
  "spin",
  "feature-buy",
  "bonus-buy",
  "pick",
  "respin",
  "wheel",
  "climb",
  "cashout",
  "gamble",
  "mission",
  "configure",
];
async function player(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) throw Error("SIGN_IN_REQUIRED");
  const db = slotDatabase(true);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw Error("INVALID_SESSION");
  const uid = data.user.id;
  const { data: profile, error: profileError } = await db
    .from("tcg_profiles")
    .select("age,status,adult_confirmed_at")
    .eq("id", uid)
    .single();
  if (
    profileError ||
    !profile ||
    profile.status !== "active" ||
    profile.age < 18 ||
    !profile.adult_confirmed_at
  )
    throw Error("ACCOUNT_INELIGIBLE");
  return { db, uid };
}
async function walletSnapshot(
  db: ReturnType<typeof slotDatabase>,
  uid: string,
) {
  const [
    { data: session, error: sessionError },
    { data: wallet, error: walletError },
  ] = await Promise.all([
    db
      .from("slot_sessions")
      .select("state")
      .eq("user_id", uid)
      .eq("game_slug", "aztec-gold")
      .maybeSingle(),
    db.from("tcg_wallets").select("balance_points").eq("user_id", uid).single(),
  ]);
  if (sessionError || walletError || !wallet) throw Error("WALLET_UNAVAILABLE");
  const state: GameState =
    session?.state?.version === 1 ? session.state : initialState();
  state.balance = Number(wallet.balance_points);
  return state;
}
function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "Round unavailable";
  const status = /SIGN_IN_REQUIRED|INVALID_SESSION/.test(message)
    ? 401
    : /ACCOUNT_INELIGIBLE|REAL_PLAY_LOCKED|Origin not allowed/.test(message)
      ? 403
      : 400;
  return NextResponse.json({ error: message }, { status, headers });
}
export async function GET(req: NextRequest) {
  try {
    const { config, available } = await readOperator();
    const realEnabled =
      available && realRelease(config) && (await slotsRealPlayOpen(slotDatabase()));
    if (req.nextUrl.searchParams.get("wallet") === "1") {
      if (!realEnabled) throw Error("REAL_PLAY_LOCKED");
      const { db, uid } = await player(req);
      const state = await walletSnapshot(db, uid);
      if (state.seq === 0) {
        state.config = structuredClone(config.settings.rules);
        state.operatorRevision = config.revision;
      }
      return NextResponse.json(
        { state, operator: config, userId: uid },
        { headers },
      );
    }
    return NextResponse.json(
      {
        leaderboard: leaderboard(),
        realEnabled,
        operator: config,
        configAvailable: available,
        mathStatus: "UNVERIFIED_TARGETS_NOT_CERTIFIED",
      },
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function POST(req: NextRequest) {
  try {
    const origin = req.headers.get("origin");
    if (
      origin &&
      ![req.headers.get("host"), req.headers.get("x-forwarded-host")].includes(
        new URL(origin).host,
      )
    )
      throw Error("Origin not allowed");
    if (
      !checkRate(req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local")
    )
      return NextResponse.json(
        { error: "Too many requests; wait one minute" },
        { status: 429, headers },
      );
    const text = await req.text();
    if (text.length > 120000)
      return NextResponse.json(
        { error: "Request too large" },
        { status: 413, headers },
      );
    const request = JSON.parse(text) as Request;
    if (
      !actions.includes(request.action) ||
      typeof request.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        request.requestId,
      ) ||
      typeof request.demo !== "boolean"
    )
      throw Error("Invalid round request");
    if (request.demo) {
      const { id, state, session } = demoSession(
        request.token,
        request.requestId,
      );
      const fingerprint = createHash("sha256")
        .update(JSON.stringify({ ...request, token: undefined }))
        .digest("hex");
      const cached = session.replies.get(request.requestId);
      if (cached) {
        if (cached.fingerprint !== fingerprint)
          throw Error("Request ID already used for a different action");
        return NextResponse.json(cached.reply, { headers });
      }
      const { config } = await readOperator();
      // Recheck AFTER the asynchronous database read, before any mutation.
      if (state.seq !== session.seq)
        throw Error("Stale demo session; retry the last action or reset demo");
      Object.assign(state, sharedMeters());
      const tuning = featureActive(state)
        ? state.config.tuning
        : config.settings.rules.tuning;
      const round = playRound(
        state,
        request,
        roundRandom(request.requestId, id),
        { tuning },
      );
      session.seq = round.state.seq;
      const reply = {
        ...round,
        token: signState(id, round.state),
        mode: "demo" as const,
        leaderboard: recordDemo(id, round.state),
      };
      session.replies.set(request.requestId, { fingerprint, reply });
      if (session.replies.size > 40)
        session.replies.delete(session.replies.keys().next().value!);
      return NextResponse.json(reply, { headers });
    }
    // Fast default-off path without requiring an auth/db request on a demo deployment.
    if (process.env.AZTEC_GOLD_REAL_ENABLED !== "true")
      throw Error("REAL_PLAY_LOCKED");
    if (request.config) throw Error("Development configuration is demo-only");
    if (request.action === "configure")
      throw Error("Development configuration is demo-only");
    const { db, uid } = await player(req);
    if (request.userId !== uid) throw Error("POINTS_ACCOUNT_CHANGED");
    const requestHash = createHash("sha256")
      .update(
        JSON.stringify({
          action: request.action,
          bet: request.bet,
          choice: request.choice ?? null,
          demo: false,
        }),
      )
      .digest("hex");
    const { data: existing, error: existingError } = await db
      .from("slot_rounds")
      .select("outcome,request_hash,status")
      .eq("user_id", uid)
      .eq("request_id", request.requestId)
      .maybeSingle();
    if (existingError) throw Error("Wallet schema unavailable");
    if (existing) {
      if (existing.request_hash !== requestHash)
        throw Error("Request ID belongs to a different action");
      if (existing.status === "paid")
        return NextResponse.json(
          { ...existing.outcome, token: "", mode: "real", leaderboard: [] },
          { headers },
        );
    }
    const { config, available } = await readOperator();
    let round: Round, expectedSeq: number, revision: number;
    if (existing) {
      round = existing.outcome;
      expectedSeq = round.state.seq - 1;
      revision = round.state.operatorRevision ?? config.revision;
    } else {
      const state = await walletSnapshot(db, uid);
      const preserve =
        featureActive(state) ||
        ["gamble", "cashout", "mission"].includes(request.action);
      if (!preserve) {
        state.config = structuredClone(config.settings.rules);
        state.operatorRevision = config.revision;
        checkOperatorBet(request.bet, config.settings);
      } else if (!state.operatorRevision) throw Error("NO_ACTIVE_POINTS_ROUND");
      revision = state.operatorRevision!;
      if (!available || !realRelease({ ...config, revision }))
        throw Error("REAL_PLAY_LOCKED");
      expectedSeq = state.seq;
      round = playRound(state, request, roundRandom(request.requestId, uid), {
        integerPoints: true,
      });
    }
    const { data: settled, error } = await db.rpc("tcg_aztec_gold_settle", {
      p_user_id: uid,
      p_request_id: request.requestId,
      p_request_hash: requestHash,
      p_expected_seq: expectedSeq,
      p_revision: revision,
      p_action: request.action,
      p_bet: request.bet,
      p_outcome: round,
    });
    if (error) throw Error(error.message);
    return NextResponse.json(
      { ...settled.outcome, token: "", mode: "real", leaderboard: [] },
      { headers },
    );
  } catch (error) {
    return failure(error);
  }
}
