import { describe, expect, test } from "vitest";
import {
  MAX_SESSION_MULTIPLIER,
  playSession,
  type MahjongSession,
  type Random,
} from "../../src/lib/mahjong";
import {
  MAHJONG_VALID_BETS,
  mahjongWalletOutcome,
  parseMahjongConfig,
  parseMahjongRequest,
  validMahjongSession,
  type MahjongWalletConfig,
} from "../../src/lib/mahjong-wallet";
import { POST } from "../../src/app/api/games/mahjong/route";
import { database, USER, OTHER } from "./mahjong-database";

const config: MahjongWalletConfig = {
  revision: 1,
  enabled: true,
  max_stake: 1000,
  payout_percent: 100,
};

function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const sampleSession = (): MahjongSession => playSession(seeded(7));

describe("Mahjong wallet outcome", () => {
  test("payout_percent scales every pay uniformly and keeps all draws", () => {
    const session = sampleSession();
    const full = mahjongWalletOutcome(session, config);
    expect(full.pay).toBeCloseTo(session.pay, 8);
    const half = mahjongWalletOutcome(session, {
      ...config,
      payout_percent: 50,
    });
    expect(half.pay).toBeCloseTo(session.pay / 2, 8);
    expect(half.spins.map((s) => s.steps.map((st) => st.grid))).toEqual(
      full.spins.map((s) => s.steps.map((st) => st.grid)),
    );
    expect(half.spins.map((s) => s.freeSpin)).toEqual(
      full.spins.map((s) => s.freeSpin),
    );
    expect(validMahjongSession(half)).toBe(true);
  });

  test("wallet outcomes pass the structural gate; tampered payloads are rejected", () => {
    const outcome = mahjongWalletOutcome(sampleSession(), config);
    expect(validMahjongSession(outcome)).toBe(true);
    const bad = (mutate: (o: Record<string, unknown>) => void) => {
      const clone = JSON.parse(JSON.stringify(outcome)) as Record<
        string,
        unknown
      >;
      mutate(clone);
      return validMahjongSession(clone);
    };
    expect(bad((o) => (o.pay = MAX_SESSION_MULTIPLIER + 1))).toBe(false);
    expect(bad((o) => (o.pay = -1))).toBe(false);
    expect(bad((o) => (o.spins = []))).toBe(false);
    expect(bad((o) => ((o.spins as unknown[]).push({})))).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        spin.pay = (spin.pay as number) + 3;
      }),
    ).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        const step = (spin.steps as Record<string, unknown>[])[0];
        ((step.grid as string[][])[0] as string[])[0] = "dragon";
      }),
    ).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        const step = (spin.steps as Record<string, unknown>[])[0];
        step.stepPay = (step.stepPay as number) + 5;
      }),
    ).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        spin.freeSpinsAwarded = 99;
      }),
    ).toBe(false);
  });

  test("strict request/config validation rejects any shape outside the allowlist", () => {
    const request = {
      idem: "mahjong_request_001",
      bet: 50,
      revision: 1,
      legal: true,
    };
    expect(parseMahjongRequest(request)).toEqual(request);
    for (const patch of [
      { bet: 150 }, // not representable on the bet wheel
      { bet: 0 },
      { outcome: {} },
      { payout: 999 },
      { revision: 0 },
      { legal: false },
      { idem: "short" },
    ]) {
      expect(() =>
        parseMahjongRequest({ ...request, ...patch }),
      ).toThrow("INVALID_REQUEST");
    }
    expect(() => parseMahjongRequest(null)).toThrow("INVALID_REQUEST");
    for (const patch of [
      { max_stake: 150 },
      { max_stake: 5000 },
      { enabled: "true" },
      { payout_percent: 101 },
      { payout_percent: 49 },
      { revision: 0 },
    ]) {
      expect(() =>
        parseMahjongConfig({ ...config, ...patch }),
      ).toThrow("INVALID_CONFIG");
    }
  });
});

describe("Mahjong settle RPC security (PGlite, real migration)", () => {
  test("atomic settle debits, pays and stores a durable round; replay is free and conflict-free", async () => {
    const db = await database();
    const outcome = mahjongWalletOutcome(sampleSession(), config);
    const settle = (bet: number, idem: string, revision = 1) =>
      db.query(
        `select public.tcg_mahjong_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [USER, idem, bet, revision, JSON.stringify(outcome)],
      );
    const first = await settle(50, "mahjong_settle_000001");
    const result = (first.rows[0] as { data: Record<string, unknown> }).data;
    expect(result.bet).toBe(50);
    const payout = Math.floor(50 * outcome.pay + 1e-9);
    expect(result.payout).toBe(payout);
    expect(result.balance).toBe(1000 - 50 + payout);
    const wallet = await db.query(
      `select balance_points from tcg_wallets where user_id='${USER}'`,
    );
    expect(
      Number((wallet.rows[0] as { balance_points: number }).balance_points),
    ).toBe(1000 - 50 + payout);
    const ledger = await db.query(
      "select delta_points,kind from tcg_ledger where user_id=$1 order by id",
      [USER],
    );
    expect(
      (ledger.rows as Array<{ delta_points: string; kind: string }>).map(
        (r) => [Number(r.delta_points), r.kind],
      ),
    ).toContainEqual([-50, "mahjong"]);

    // Replay with the same key: identical detail, no second debit.
    const replay = await settle(50, "mahjong_settle_000001");
    expect((replay.rows[0] as { data: Record<string, unknown> }).data.id).toBe(
      result.id,
    );
    const walletAfter = await db.query(
      `select balance_points from tcg_wallets where user_id='${USER}'`,
    );
    expect(
      Number((walletAfter.rows[0] as { balance_points: number }).balance_points),
    ).toBe(1000 - 50 + payout);
    const rounds = await db.query(
      `select count(*)::int as n from tcg_game_rounds where idempotency_key='mahjong_settle_000001'`,
    );
    expect((rounds.rows[0] as { n: number }).n).toBe(1);

    // Same key, different bet: hard conflict.
    await expect(settle(20, "mahjong_settle_000001")).rejects.toThrow(
      /IDEMPOTENCY_CONFLICT/,
    );
    await db.close();
  });

  test("config gates, revision match, bet whitelist, balance and eligibility", async () => {
    const outcome = mahjongWalletOutcome(sampleSession(), config);
    const settle = (
      db: Awaited<ReturnType<typeof database>>,
      user: string,
      bet: number,
      idem: string,
      revision = 1,
    ) =>
      db.query(
        `select public.tcg_mahjong_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [user, idem, bet, revision, JSON.stringify(outcome)],
      );

    // Disabled config.
    {
      const db = await database({ enabled: false });
      await expect(
        settle(db, USER, 50, "mahjong_gate_0000001"),
      ).rejects.toThrow(/GAME_DISABLED/);
      await db.close();
    }
    // Revision mismatch.
    {
      const db = await database();
      await expect(
        settle(db, USER, 50, "mahjong_gate_0000002", 2),
      ).rejects.toThrow(/CONFIG_CHANGED/);
      await db.close();
    }
    // Bet whitelist: 150 is not representable (coin × level × 20).
    {
      const db = await database();
      await expect(
        settle(db, USER, 150, "mahjong_gate_0000003"),
      ).rejects.toThrow(/INVALID_BET/);
      await expect(
        settle(db, USER, 2000, "mahjong_gate_0000004"),
      ).rejects.toThrow(/INVALID_BET/);
      await db.close();
    }
    // Insufficient points.
    {
      const db = await database();
      await db.exec(`update tcg_wallets set balance_points=5 where user_id='${USER}'`);
      await expect(
        settle(db, USER, 10, "mahjong_gate_0000005"),
      ).rejects.toThrow(/INSUFFICIENT_POINTS/);
      await db.close();
    }
    // Ineligible profile.
    {
      const db = await database();
      await db.exec(
        `update tcg_profiles set status='banned' where id='${OTHER}'`,
      );
      await expect(
        settle(db, OTHER, 50, "mahjong_gate_0000006"),
      ).rejects.toThrow(/ACCOUNT_INELIGIBLE/);
      await db.close();
    }
    // Daily round limit (test GUC).
    {
      const db = await database();
      await db.exec("select set_config('test.limit','1',false)");
      await settle(db, USER, 10, "mahjong_gate_0000007");
      await expect(
        settle(db, USER, 10, "mahjong_gate_0000008"),
      ).rejects.toThrow(/DAILY_LIMIT_REACHED/);
      await db.close();
    }
  });

  test("outcome shape is validated server-side before any points move", async () => {
    const db = await database();
    const base = mahjongWalletOutcome(sampleSession(), config);
    const settle = (outcome: unknown, idem: string) =>
      db.query(
        `select public.tcg_mahjong_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [USER, idem, 50, 1, JSON.stringify(outcome)],
      );

    await expect(settle(null, "mahjong_shape_000001")).rejects.toThrow(
      /INVALID_OUTCOME/,
    );
    const noSpins = { ...base, spins: [] };
    await expect(settle(noSpins, "mahjong_shape_000002")).rejects.toThrow(
      /INVALID_OUTCOME/,
    );
    const huge = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    huge.pay = 5000;
    await expect(settle(huge, "mahjong_shape_000003")).rejects.toThrow(
      /INVALID_OUTCOME/,
    );
    const tampered = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    const spin = (tampered.spins as Record<string, unknown>[])[0];
    const step = (spin.steps as Record<string, unknown>[])[0];
    step.stepPay = (step.stepPay as number) + 5;
    spin.pay = (spin.pay as number) + 5;
    tampered.pay = (tampered.pay as number) + 5;
    await expect(settle(tampered, "mahjong_shape_000004")).rejects.toThrow(
      /INVALID_OUTCOME/,
    );
    const badSymbol = JSON.parse(JSON.stringify(base)) as Record<string, unknown>;
    const s2 = (badSymbol.spins as Record<string, unknown>[])[0];
    const st2 = (s2.steps as Record<string, unknown>[])[0];
    ((st2.grid as string[][])[0] as string[])[0] = "dragon";
    await expect(settle(badSymbol, "mahjong_shape_000005")).rejects.toThrow(
      /INVALID_OUTCOME/,
    );

    // Nothing above may have moved money.
    const wallet = await db.query(
      `select balance_points from tcg_wallets where user_id='${USER}'`,
    );
    expect(
      Number((wallet.rows[0] as { balance_points: number }).balance_points),
    ).toBe(1000);
    await db.close();
  });

  test("the RPC whitelist matches the wheel bets and the migration ships disabled", async () => {
    const db = await database({ enabled: false });
    const cfg = await db.query("select enabled,revision from tcg_mahjong_config");
    expect(cfg.rows[0]).toEqual({ enabled: false, revision: 1 });
    expect(MAHJONG_VALID_BETS).toContain(10);
    expect(MAHJONG_VALID_BETS).toContain(1000);
    expect(MAHJONG_VALID_BETS).not.toContain(150);
    await db.close();
  });
});

describe("Mahjong route contract", () => {
  const req = (body: unknown) =>
    new Request("http://localhost/api/games/mahjong", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  test("malformed bodies are rejected before any money path", async () => {
    expect((await POST(req("not json"))).status).toBe(400);
    expect((await POST(req(null))).status).toBe(400);
    expect(
      (await POST(req({ idem: "mahjong_request_001", bet: 150, revision: 1, seed: 1 })))
        .status,
    ).toBe(400);
    expect(
      (await POST(req({ idem: "mahjong_request_001", bet: 150, revision: 1 })))
        .status,
    ).toBe(400);
  });

  test("a valid body without a session token cannot settle", async () => {
    const response = await POST(
      req({ idem: "mahjong_request_001", bet: 50, revision: 1 }),
    );
    expect(response.status).toBe(401);
  });
});
