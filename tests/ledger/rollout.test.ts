import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { database, client, USER } from "./database";

const boundary = vi.hoisted(() => ({
  admin: null as unknown,
  outcome: vi.fn(() => ({ pay: 2, spins: [{}] })),
}));
vi.mock("../../src/lib/supabase-admin", () => ({
  getSupabaseAdmin: () => boundary.admin,
  userIdFromBearer: async () => "00000000-0000-4000-8000-000000000001",
}));
vi.mock("../../src/lib/aztec-wallet", async (original) => ({
  ...(await original<typeof import("../../src/lib/aztec-wallet")>()),
  walletOutcome: boundary.outcome,
}));
vi.mock("../../src/lib/solara-wallet", async (original) => ({
  ...(await original<typeof import("../../src/lib/solara-wallet")>()),
  solaraWalletOutcome: boundary.outcome,
}));
import { POST as aztec } from "../../src/app/api/games/aztec/route";
import { POST as solara } from "../../src/app/api/games/solara/route";

const request = (game: string, key: string, bet = 10) =>
  new Request(`http://localhost/api/games/${game}`, {
    method: "POST",
    headers: {
      Authorization: "Bearer test",
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify({ bet, revision: 1, idem: key }),
  });
const state = async (db: PGlite) =>
  (
    await db.query<{
      balance_points: number;
      journal_count: number;
      round_count: number;
    }>(
      `select balance_points,
  (select count(*)::int from tcg_ledger) as journal_count,
  (select count(*)::int from tcg_game_rounds) as round_count
  from tcg_wallets where user_id=$1`,
      [USER],
    )
  ).rows[0];

describe("deployment compatibility — paid slots without the unfinished migration", () => {
  let legacy: PGlite;
  let migrated: PGlite;
  beforeAll(async () => {
    legacy = await database({ hardened: false });
    migrated = await database();
  }, 30000);
  beforeEach(() => {
    vi.stubEnv("SLOT_WALLET_IDEMPOTENCY_V2_ENABLED", undefined);
    boundary.admin = client(legacy);
    boundary.outcome.mockClear();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await legacy?.close();
    await migrated?.close();
  });

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s works with production-shaped legacy schema; ten same-key requests settle only once",
    async (game, post) => {
      expect(
        (
          await legacy.query<{ relation: string | null }>(
            "select to_regclass('public.idempotency_keys') as relation",
          )
        ).rows[0].relation,
      ).toBeNull();
      const adapter = client(legacy);
      const rpc = vi.fn(adapter.rpc.bind(adapter));
      boundary.admin = { rpc, from: adapter.from.bind(adapter) };
      const before = await state(legacy);
      const key = crypto.randomUUID();
      const responses = await Promise.all(
        Array.from({ length: 10 }, () => post(request(game, key))),
      );
      expect(responses.every((response) => response.status === 200)).toBe(true);
      const bodies: unknown[] = await Promise.all(
        responses.map((response) => response.json()),
      );
      expect(
        bodies.every(
          (body) => JSON.stringify(body) === JSON.stringify(bodies[0]),
        ),
      ).toBe(true);
      const after = await state(legacy);
      expect(Number(after.balance_points)).toBe(
        Number(before.balance_points) + 10,
      );
      expect(after.round_count).toBe(Number(before.round_count) + 1);
      expect(after.journal_count).toBe(Number(before.journal_count) + 2);
      expect(
        rpc.mock.calls.every(([name]) => name === `tcg_${game}_settle`),
      ).toBe(true);
      // Recovery must happen before consulting today's settings or generating RNG.
      await legacy.exec(
        `update tcg_${game}_config set enabled=false,revision=2`,
      );
      boundary.outcome.mockClear();
      try {
        const replay = await post(request(game, key));
        expect(replay.status).toBe(200);
        expect(await replay.json()).toEqual(bodies[0]);
        expect(boundary.outcome).not.toHaveBeenCalled();
        expect(await state(legacy)).toEqual(after);
        const conflict = await post(request(game, key, 20));
        expect(conflict.status).toBe(409);
        expect(await conflict.json()).toEqual({
          error: "IDEMPOTENCY_CONFLICT",
        });
      } finally {
        await legacy.exec(
          `update tcg_${game}_config set enabled=true,revision=1`,
        );
      }
    },
  );

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s opt-in with missing v2 schema fails closed, never calls legacy money RPC",
    async (game, post) => {
      vi.stubEnv("SLOT_WALLET_IDEMPOTENCY_V2_ENABLED", "true");
      const adapter = client(legacy);
      const rpc = vi.fn(adapter.rpc.bind(adapter));
      boundary.admin = { rpc, from: adapter.from.bind(adapter) };
      const before = await state(legacy);
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const response = await post(request(game, crypto.randomUUID()));
        expect(response.status).toBe(503);
        expect(await response.json()).toEqual({ error: "WALLET_UNAVAILABLE" });
        expect(rpc.mock.calls.map(([name]) => name)).toEqual([
          "tcg_idempotency_claim",
        ]);
        expect(boundary.outcome).not.toHaveBeenCalled();
        expect(await state(legacy)).toEqual(before);
        expect(log).toHaveBeenCalledWith("slot_wallet_error", {
          game,
          stage: "settlement",
          category: "dependency_or_settlement",
        });
      } finally {
        log.mockRestore();
      }
    },
  );

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s preserves an unknown result after committed legacy RPC; retry replays without a second charge",
    async (game, post) => {
      const adapter = client(legacy);
      const rpc = vi.fn(async (...args: Parameters<typeof adapter.rpc>) => {
        const result = await adapter.rpc(...args);
        if (!result.error)
          return { data: null, error: { message: "SIMULATED_RESPONSE_LOST" } };
        return result;
      });
      boundary.admin = { rpc, from: adapter.from.bind(adapter) };
      const before = await state(legacy);
      const key = crypto.randomUUID();
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        expect((await post(request(game, key))).status).toBe(503);
        const committed = await state(legacy);
        expect(Number(committed.balance_points)).toBe(
          Number(before.balance_points) + 10,
        );
        expect(committed.round_count).toBe(Number(before.round_count) + 1);
        const replay = await post(request(game, key));
        expect(replay.status).toBe(200);
        expect(rpc).toHaveBeenCalledTimes(1);
        expect(await state(legacy)).toEqual(committed);
      } finally {
        log.mockRestore();
      }
    },
  );

  it("does not treat history lookup failure as an absent round or generate a new result", async () => {
    const adapter = client(legacy);
    const rpc = vi.fn(adapter.rpc.bind(adapter));
    boundary.admin = {
      rpc,
      from: () => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => ({
            data: null,
            error: { message: "OFFLINE" },
          }),
        };
        return chain;
      },
    };
    const before = await state(legacy);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await aztec(request("aztec", crypto.randomUUID()))).status).toBe(
        503,
      );
      expect(rpc).not.toHaveBeenCalled();
      expect(boundary.outcome).not.toHaveBeenCalled();
      expect(await state(legacy)).toEqual(before);
    } finally {
      log.mockRestore();
    }
  });

  it.each([
    ["aztec", aztec],
    ["solara", solara],
  ] as const)(
    "%s recovers a pre-v2 round after opt-in, even with changed/disabled settings",
    async (game, post) => {
      boundary.admin = client(migrated);
      const key = crypto.randomUUID();
      const initial = await post(request(game, key));
      expect(initial.status).toBe(200);
      const body: unknown = await initial.json();
      const before = await state(migrated);
      await migrated.exec(
        `update tcg_${game}_config set enabled=false,revision=2`,
      );
      vi.stubEnv("SLOT_WALLET_IDEMPOTENCY_V2_ENABLED", "true");
      boundary.outcome.mockClear();
      try {
        const replay = await post(request(game, key));
        expect(replay.status).toBe(200);
        expect(await replay.json()).toEqual(body);
        expect(boundary.outcome).not.toHaveBeenCalled();
        expect(await state(migrated)).toEqual(before);
      } finally {
        await migrated.exec(
          `update tcg_${game}_config set enabled=true,revision=1`,
        );
      }
    },
  );
});
