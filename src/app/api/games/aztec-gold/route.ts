import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { playRound } from "@/lib/slot/engine";
import {
  DEFAULT_CONFIG,
  initialState,
  type Request,
  type Round,
} from "@/lib/slot/types";
import {
  checkRate,
  demoSession,
  leaderboard,
  recordDemo,
  roundRandom,
  sharedMeters,
  signState,
} from "@/lib/slot/server-session";
import { createHash } from "node:crypto";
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
export async function GET() {
  return NextResponse.json(
    {
      leaderboard: leaderboard(),
      realEnabled:
        process.env.AZTEC_GOLD_REAL_ENABLED === "true" &&
        process.env.AZTEC_GOLD_MATH_APPROVED === "true",
      mathStatus: "UNVERIFIED_TARGETS_NOT_CERTIFIED",
    },
    { headers },
  );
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
      return NextResponse.json(
        { error: "Origin not allowed" },
        { status: 403, headers },
      );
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
      !/^[0-9a-f-]{36}$/i.test(request.requestId) ||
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
      if (state.seq !== session.seq)
        throw Error("Stale demo session; retry the last action or reset demo");
      Object.assign(state, sharedMeters());
      // No await between reading and advancing the signed session: demo actions serialize
      // within this process. Paid rounds use a database row lock and sequence compare.
      const round = playRound(
        state,
        request,
        roundRandom(request.requestId, id),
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
    // Never enable paid play merely because a client is authenticated. Release requires
    // explicit operational AND independent math approval, plus service-role credentials.
    if (
      process.env.AZTEC_GOLD_REAL_ENABLED !== "true" ||
      process.env.AZTEC_GOLD_MATH_APPROVED !== "true"
    )
      return NextResponse.json(
        {
          error:
            "Real-money play is not enabled; use demo. Math targets are not certified.",
        },
        { status: 403, headers },
      );
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (
      !url ||
      !key ||
      !process.env.AZTEC_GOLD_SESSION_SECRET ||
      process.env.AZTEC_GOLD_SESSION_SECRET.length < 32
    )
      throw Error("Wallet service unavailable");
    const auth = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!auth)
      return NextResponse.json(
        { error: "Sign in first" },
        { status: 401, headers },
      );
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: user, error: authError } = await db.auth.getUser(auth);
    if (authError || !user.user)
      return NextResponse.json(
        { error: "Invalid session" },
        { status: 401, headers },
      );
    const uid = user.user.id;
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
    const { data: profile } = await db
      .from("tcg_profiles")
      .select("age,status,adult_confirmed_at")
      .eq("id", uid)
      .single();
    if (
      !profile ||
      profile.status !== "active" ||
      profile.age < 18 ||
      !profile.adult_confirmed_at
    )
      return NextResponse.json(
        { error: "An active, age-confirmed adult account is required" },
        { status: 403, headers },
      );
    if (request.config) throw Error("Development configuration is demo-only");
    const { data: existing, error: existingError } = await db
      .from("slot_rounds")
      .select("outcome,request_hash")
      .eq("user_id", uid)
      .eq("request_id", request.requestId)
      .maybeSingle();
    if (existingError) throw Error("Wallet schema unavailable");
    let round: Round;
    if (existing) {
      if (existing.request_hash !== requestHash)
        throw Error("Request ID belongs to a different action");
      round = existing.outcome as Round;
    } else {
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
        db
          .from("tcg_wallets")
          .select("balance_points")
          .eq("user_id", uid)
          .single(),
      ]);
      if (sessionError || walletError || !wallet)
        throw Error("Wallet unavailable");
      const state = session?.state ?? initialState();
      state.balance = Number(wallet.balance_points);
      state.config = structuredClone(DEFAULT_CONFIG);
      round = playRound(state, request, roundRandom(request.requestId, uid));
      round.cost = Math.ceil(round.cost);
      round.payout = Math.floor(round.payout);
      const { data: placed, error } = await db.rpc("place_bet", {
        amount: round.cost,
        p_request_id: request.requestId,
        p_user_id: uid,
        p_expected_seq: state.seq,
        p_outcome: round,
        p_request_hash: requestHash,
      });
      if (error) throw Error(error.message);
      round = placed.outcome;
    }
    const { data: credited, error } = await db.rpc("credit_win", {
      amount: round.payout,
      p_request_id: request.requestId,
      p_user_id: uid,
    });
    if (error)
      throw Error(
        "Settlement pending. Retry the same action; do not start another round.",
      );
    return NextResponse.json(
      { ...credited.outcome, token: "", mode: "real", leaderboard: [] },
      { headers },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Round unavailable";
    return NextResponse.json({ error: message }, { status: 400, headers });
  }
}
