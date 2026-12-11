import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { POST as launch } from "../../src/app/api/games/pgsoft/launch/route";
import { POST as verifySession } from "../../src/app/api/games/pgsoft/verify-session/route";
import { POST as callback } from "../../src/app/api/games/pgsoft/callback/route";
import { GET as mockGame } from "../../src/app/api/games/pgsoft/mock/game/route";
import { buildPgsoftLaunchUrl, sandboxGameUrl } from "../../src/lib/pgsoft/server";

const req = (url: string, body: unknown, type = "application/json") =>
  new Request(url, {
    method: "POST",
    headers: { "Content-Type": type },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const saved: Record<string, string | undefined> = {};
beforeAll(() => {
  for (const key of [
    "PGSOFT_OPERATOR_TOKEN",
    "PGSOFT_SECRET_KEY",
    "PGSOFT_PUBLIC_DOMAIN",
    "NEXT_PUBLIC_SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ]) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});
afterAll(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("PG Soft bridge route contract (no credentials configured)", () => {
  test("launch validates the body before any money path", async () => {
    expect((await launch(req("http://x/api/games/pgsoft/launch", "not json"))).status).toBe(400);
    expect(
      (await launch(req("http://x/api/games/pgsoft/launch", { gameId: "pirate-copy", mode: "demo" })))
        .status,
    ).toBe(400);
    expect(
      (await launch(req("http://x/api/games/pgsoft/launch", { gameId: "fortune-tiger", mode: "hack" })))
        .status,
    ).toBe(400);
    // A valid body without a session token cannot open one.
    const response = await launch(
      req("http://x/api/games/pgsoft/launch", { gameId: "fortune-tiger", mode: "demo" }),
    );
    expect(response.status).toBe(401);
  });

  test("verify-session and wallet callbacks refuse unknown credentials", async () => {
    const form = (data: Record<string, string>) =>
      req(
        "http://x/api/games/pgsoft/verify-session",
        new URLSearchParams(data).toString(),
        "application/x-www-form-urlencoded",
      );
    const bad = await verifySession(
      form({ operator_token: "x", secret_key: "y", operator_player_session: "z" }),
    );
    expect(bad.status).toBe(401);
    expect((await bad.json()).errorcode).toBe(1001);

    const noAction = await callback(req("http://x/api/games/pgsoft/callback", {}));
    expect(noAction.status).toBe(400);
    const noCreds = await callback(
      req("http://x/api/games/pgsoft/callback", { action: "get_balance", player_id: "u" }),
    );
    expect(noCreds.status).toBe(401);
    const sessionIsNotWalletAuth = await callback(
      req("http://x/api/games/pgsoft/callback", {
        action: "credit",
        session: "session-token-attacker-controlled",
        round_id: "round-1",
        txn_id: "txn-1",
        amount: 100000,
      }),
    );
    expect(sessionIsNotWalletAuth.status).toBe(401);

    process.env.PGSOFT_OPERATOR_TOKEN = "trusted-operator";
    process.env.PGSOFT_SECRET_KEY = "trusted-secret";
    try {
      const verifyWithoutSession = await verifySession(
        form({ operator_token: "trusted-operator", secret_key: "trusted-secret" }),
      );
      expect(verifyWithoutSession.status).toBe(400);

      const playerIdIsNotASession = await callback(
        req("http://x/api/games/pgsoft/callback", {
          action: "get_balance",
          operator_token: "trusted-operator",
          secret_key: "trusted-secret",
          player_id: "u",
        }),
      );
      expect(playerIdIsNotASession.status).toBe(400);
      expect((await playerIdIsNotASession.json()).message).toBe("INVALID_REQUEST");
    } finally {
      delete process.env.PGSOFT_OPERATOR_TOKEN;
      delete process.env.PGSOFT_SECRET_KEY;
    }
  });

  test("with credentials set, the documented launch URL is built from env", () => {
    process.env.PGSOFT_OPERATOR_TOKEN = "op-token-123";
    process.env.PGSOFT_SECRET_KEY = "shared-secret";
    process.env.PGSOFT_PUBLIC_DOMAIN = "https://launch.example-provider.com";
    const url = buildPgsoftLaunchUrl({
      gameId: "fortune-tiger",
      mode: "real",
      playerSession: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      language: "en",
    });
    expect(url).toBe(
      "https://launch.example-provider.com/fortune-tiger/?btt=1&ot=op-token-123&ops=aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee&l=en",
    );
    // Demo launch is same-origin but deliberately carries no session token.
    expect(sandboxGameUrl({ gameId: "fortune-tiger" })).toBe(
      "/api/games/pgsoft/mock/game?game=fortune-tiger&mode=demo",
    );
    delete process.env.PGSOFT_OPERATOR_TOKEN;
    delete process.env.PGSOFT_SECRET_KEY;
    delete process.env.PGSOFT_PUBLIC_DOMAIN;
  });

  test("the sandbox client is demo-only and cannot reach wallet callbacks", async () => {
    const response = await mockGame(
      new Request("http://x/api/games/pgsoft/mock/game?mode=demo&game=fortune-tiger"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    const html = await response.text();
    expect(html).toContain("Demo mock — isolated free credits");
    expect(html).toContain("Demo credits");
    expect(html).not.toContain("/api/games/pgsoft/callback");
    expect(html).not.toContain("txn_id");

    const real = await mockGame(
      new Request("http://x/api/games/pgsoft/mock/game?mode=real&game=fortune-tiger"),
    );
    expect(real.status).toBe(403);
  });

  test("PGSoft body parsers reject oversize streaming requests before auth", async () => {
    const body = JSON.stringify({ action: "get_balance", padding: "x".repeat(9000) });
    const callbackResponse = await callback(
      req("http://x/api/games/pgsoft/callback", body),
    );
    expect(callbackResponse.status).toBe(413);

    const verifyResponse = await verifySession(
      req(
        "http://x/api/games/pgsoft/verify-session",
        new URLSearchParams({ operator_token: "x", padding: "x".repeat(9000) }).toString(),
        "application/x-www-form-urlencoded",
      ),
    );
    expect(verifyResponse.status).toBe(413);
  });
});
