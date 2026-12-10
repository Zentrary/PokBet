import { randomUUID } from "node:crypto";
import { getSupabaseAdmin, userIdFromBearer } from "@/lib/supabase-admin";
import { slotsRealPlayOpen } from "@/lib/slot/real-play-gate";
import { findGame, type PgsoftMode } from "@/lib/pgsoft/types";
import {
  buildPgsoftLaunchUrl,
  pgsoftLiveConfigured,
  sandboxGameUrl,
} from "@/lib/pgsoft/server";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: { "Cache-Control": "no-store" } });

type LaunchBody = { gameId: string; mode: PgsoftMode };

function parseLaunch(value: unknown): LaunchBody | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (Object.keys(raw).some((k) => !["gameId", "mode"].includes(k))) return null;
  const gameId = typeof raw.gameId === "string" ? raw.gameId : "";
  const mode = raw.mode;
  if (!findGame(gameId)) return null;
  if (mode !== "demo" && mode !== "real") return null;
  return { gameId, mode };
}

/**
 * POST /api/games/pgsoft/launch — start one provider session for the signed-in
 * member and return the URL to render in an iframe. Live mode builds the
 * documented PGSoft launch URL once credentials are configured; until then
 * (or in sandbox mode) the same-origin sandbox client speaks the identical
 * wallet contract so the whole flow stays playable and testable.
 */
export async function POST(request: Request) {
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "INVALID_REQUEST" }, 400);
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) {
        await reader.cancel();
        return json({ error: "INVALID_REQUEST" }, 413);
      }
      chunks.push(value);
    }
    let input: LaunchBody | null = null;
    try {
      input = parseLaunch(JSON.parse(Buffer.concat(chunks).toString("utf8")));
    } catch {
      return json({ error: "INVALID_REQUEST" }, 400);
    }
    if (!input) return json({ error: "INVALID_REQUEST" }, 400);
    const token = request.headers
      .get("authorization")
      ?.match(/^Bearer (.+)$/i)?.[1];
    const uid = token ? await userIdFromBearer(token) : null;
    if (!uid) return json({ error: "AUTH_REQUIRED" }, 401);

    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("tcg_pgsoft_config")
      .select("*")
      .eq("id", true)
      .single();
    if (error || !data) return json({ error: "CONFIG_UNAVAILABLE" }, 503);
    const config = data as {
      enabled: boolean;
      demo_enabled: boolean;
      mode: "sandbox" | "live";
    };
    if (input.mode === "real") {
      if (!config.enabled) return json({ error: "GAME_DISABLED" }, 503);
      if (!(await slotsRealPlayOpen(db))) return json({ error: "GAME_DISABLED" }, 503);
    } else if (!config.demo_enabled) {
      return json({ error: "GAME_DISABLED" }, 503);
    }

    const playerSession = randomUUID();
    const opened = await db.rpc("tcg_pgsoft_session_open", {
      p_uid: uid,
      p_game: input.gameId,
      p_mode: input.mode,
      p_session: playerSession,
    });
    if (opened.error) {
      console.error("pgsoft session open failed", {
        message: opened.error.message,
      });
      return json({ error: "RESULT_UNKNOWN_RETRY" }, 503);
    }

    const live = config.mode === "live" && pgsoftLiveConfigured();
    const url = live
      ? buildPgsoftLaunchUrl({
          gameId: input.gameId,
          mode: input.mode,
          playerSession,
          language: "en",
        })
      : sandboxGameUrl({
          gameId: input.gameId,
          mode: input.mode,
          playerSession,
        });
    return json({
      url,
      sessionId: (opened.data as { session_id: string }).session_id,
      playerSession,
      gameId: input.gameId,
      mode: input.mode,
      servedBy: live ? "provider" : "sandbox",
    });
  } catch (error) {
    console.error("pgsoft launch failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    return json({ error: "RESULT_UNKNOWN_RETRY" }, 503);
  }
}
