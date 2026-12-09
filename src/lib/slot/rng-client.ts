import { supabase } from "@/lib/supabase";
import type { Request, Round } from "./types";
export type SpinReply = Round & {
  token: string;
  mode: "demo" | "real";
  leaderboard: { name: string; score: number }[];
};
/** The browser never generates a grid, evaluates wins or chooses bonus prizes. */
export async function requestRound(
  request: Request,
  signal?: AbortSignal,
): Promise<SpinReply> {
  const { data } = await supabase.auth.getSession();
  if (
    !request.demo &&
    (!request.userId || request.userId !== data.session?.user.id)
  )
    throw Error(
      "POINTS_ACCOUNT_CHANGED: sign in to the account that started this request",
    );
  const response = await fetch("/api/games/aztec-gold", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(data.session
        ? { Authorization: `Bearer ${data.session.access_token}` }
        : {}),
    },
    body: JSON.stringify(request),
    signal,
  });
  const reply = await response.json();
  if (!response.ok)
    throw Error(
      reply.error ||
        "The server could not confirm this round. Retry the same request.",
    );
  if (
    !reply.state ||
    !Array.isArray(reply.frames) ||
    !Number.isFinite(reply.state.balance)
  )
    throw Error("Invalid server response; retry the same request");
  return reply;
}
