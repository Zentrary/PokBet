import { describe, expect, test } from "vitest";
import {
  MAX_SESSION_MULTIPLIER,
  playChain,
  BETS,
  type AyutthayaSession,
  type Random,
} from "../../src/lib/ayutthaya";
import {
  ayutthayaWalletOutcome,
  parseAyutthayaConfig,
  parseAyutthayaRequest,
  validAyutthayaSession,
  type AyutthayaWalletConfig,
} from "../../src/lib/ayutthaya-wallet";
import { POST } from "../../src/app/api/games/ayutthaya/route";
import { database, USER, OTHER } from "./database";

const config: AyutthayaWalletConfig = {
  revision: 1,
  enabled: true,
  max_stake: 500,
  payout_percent: 100,
};

function seeded(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const sampleSession = (): AyutthayaSession => playChain(seeded(7));

describe("Ayutthaya wallet outcome", () => {
  test("payout_percent scales every pay uniformly and keeps all draws", () => {
    const session = sampleSession();
    const full = ayutthayaWalletOutcome(session, config);
    expect(full.pay).toBeCloseTo(session.pay, 8);
    const half = ayutthayaWalletOutcome(session, {
      ...config,
      payout_percent: 50,
    });
    expect(half.pay).toBeCloseTo(session.pay / 2, 8);
    expect(half.spins.map((s) => s.grid)).toEqual(full.spins.map((s) => s.grid));
    expect(half.spins.map((s) => s.golden)).toEqual(
      full.spins.map((s) => s.golden),
    );
    expect(validAyutthayaSession(half)).toBe(true);
  });

  test("wallet outcomes pass the structural gate; tampered payloads are rejected", () => {
    const outcome = ayutthayaWalletOutcome(sampleSession(), config);
    expect(validAyutthayaSession(outcome)).toBe(true);
    const bad = (mutate: (o: Record<string, unknown>) => void) => {
      const clone = JSON.parse(JSON.stringify(outcome)) as Record<
        string,
        unknown
      >;
      mutate(clone);
      return validAyutthayaSession(clone);
    };
    expect(bad((o) => (o.pay = MAX_SESSION_MULTIPLIER + 1))).toBe(false);
    expect(bad((o) => (o.pay = -1))).toBe(false);
    expect(bad((o) => (o.spins = []))).toBe(false);
    expect(bad((o) => ((o.spins as unknown[]).push({})))).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        spin.featureMult = 5;
      }),
    ).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        (spin.grid as string[][])[0][0] = "dragon";
      }),
    ).toBe(false);
    expect(
      bad((o) => {
        const spin = (o.spins as Record<string, unknown>[])[0];
        spin.pay = (spin.pay as number) + 3;
      }),
    ).toBe(false);
  });

  test("strict request/config validation rejects any shape outside the allowlist", () => {
    const request = {
      idem: "ayutthaya_request_01",
      bet: 50,
      revision: 1,
      legal: true,
    };
    expect(parseAyutthayaRequest(request)).toEqual(request);
    for (const patch of [
      { bet: 12 },
      { outcome: {} },
      { payout: 999 },
      { revision: 0 },
      { legal: false },
      { idem: "short" },
    ]) {
      expect(() =>
        parseAyutthayaRequest({ ...request, ...patch }),
      ).toThrow("INVALID_REQUEST");
    }
    expect(() => parseAyutthayaRequest(null)).toThrow("INVALID_REQUEST");
    for (const patch of [
      { max_stake: 501 },
      { enabled: "true" },
      { payout_percent: 101 },
      { payout_percent: 49 },
      { revision: 0 },
    ]) {
      expect(() =>
        parseAyutthayaConfig({ ...config, ...patch }),
      ).toThrow("INVALID_CONFIG");
    }
  });
});

describe("Ayutthaya settle RPC security (PGlite, real migration)", () => {
  test("atomic settle debits, pays and stores a durable round; replay is free and conflict-free", async () => {
    const db = await database();
    const outcome = ayutthayaWalletOutcome(sampleSession(), config);
    const settle = (bet: number, idem: string, revision = 1) =>
      db.query(
        `select public.tcg_ayutthaya_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [USER, idem, bet, revision, JSON.stringify(outcome)],
      );
    const first = await settle(50, "ayutthaya_settle_0001");
    const result = (first.rows[0] as { data: Record<string, unknown> }).data;
    expect(result.bet).toBe(50);
    const payout = Math.floor(50 * outcome.pay + 1e-9);
    expect(result.payout).toBe(payout);
    expect(result.balance).toBe(1000 - 50 + payout);
    const wallet = await db.query(
      `select balance_points from tcg_wallets where user_id='${USER}'`,
    );
    expect(Number((wallet.rows[0] as { balance_points: number }).balance_points)).toBe(
      1000 - 50 + payout,
    );
    const ledger = await db.query(
      "select delta_points,kind from tcg_ledger where user_id=$1 order by id",
      [USER],
    );
    expect(
      (ledger.rows as Array<{ delta_points: string; kind: string }>).map(
        (r) => [Number(r.delta_points), r.kind],
      ),
    ).toContainEqual([-50, "ayutthaya"]);

    // Replay with the same key: identical detail, no second debit.
    const replay = await settle(50, "ayutthaya_settle_0001");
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
      `select count(*)::int as n from tcg_game_rounds where idempotency_key='ayutthaya_settle_0001'`,
    );
    expect((rounds.rows[0] as { n: number }).n).toBe(1);

    // Same key, different bet: hard conflict.
    await expect(settle(20, "ayutthaya_settle_0001")).rejects.toThrow(
      /IDEMPOTENCY_CONFLICT/,
    );
    await db.close();
  });

  test("config gates, revision match, bet whitelist, balance and eligibility", async () => {
    const outcome = ayutthayaWalletOutcome(sampleSession(), config);
    const settle = (
      db: Awaited<ReturnType<typeof database>>,
      bet: number,
      idem: string,
      revision = 1,
      uid = USER,
    ) =>
      db.query(
        `select public.tcg_ayutthaya_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [uid, idem, bet, revision, JSON.stringify(outcome)],
      );

    // Disabled config refuses play entirely.
    const off = await database({ enabled: false });
    await expect(settle(off, 50, "ayutthaya_gate_00001")).rejects.toThrow(
      /GAME_DISABLED/,
    );
    await off.close();

    const db = await database();
    await expect(settle(db, 50, "ayutthaya_gate_00002", 2)).rejects.toThrow(
      /CONFIG_CHANGED/,
    );
    for (const bet of [12, 5, 600, 700]) {
      await expect(settle(db, bet, "ayutthaya_gate_00003")).rejects.toThrow(
        /INVALID_BET/,
      );
    }
    await db.exec("update tcg_ayutthaya_config set max_stake=100");
    await expect(settle(db, 200, "ayutthaya_gate_00004")).rejects.toThrow(
      /INVALID_BET/,
    );
    await db.exec("update tcg_ayutthaya_config set max_stake=500");

    await db.exec(`update tcg_wallets set balance_points=10 where user_id='${USER}'`);
    await expect(settle(db, 50, "ayutthaya_gate_00005")).rejects.toThrow(
      /INSUFFICIENT_POINTS/,
    );
    await db.exec(`update tcg_wallets set balance_points=1000 where user_id='${USER}'`);

    await db.exec(`update tcg_profiles set age=17 where id='${USER}'`);
    await expect(settle(db, 50, "ayutthaya_gate_00006")).rejects.toThrow(
      /ACCOUNT_INELIGIBLE/,
    );
    await db.exec(`update tcg_profiles set age=25,status='banned' where id='${USER}'`);
    await expect(settle(db, 50, "ayutthaya_gate_00007")).rejects.toThrow(
      /ACCOUNT_INELIGIBLE/,
    );
    await db.exec(`update tcg_profiles set age=25,status='active' where id='${USER}'`);

    // Daily round limit is enforced through the settings hook.
    await db.exec("select set_config('test.limit','2',false)");
    await settle(db, 10, "ayutthaya_gate_00008");
    await settle(db, 10, "ayutthaya_gate_00009");
    await expect(settle(db, 10, "ayutthaya_gate_00010")).rejects.toThrow(
      /DAILY_LIMIT_REACHED/,
    );
    // The limit is per-account: another member can still play.
    await settle(db, 10, "ayutthaya_gate_00011", 1, OTHER);
    await db.close();
  });

  test("outcome shape is validated server-side before any points move", async () => {
    const db = await database();
    const settle = (outcome: unknown, idem: string) =>
      db.query(
        `select public.tcg_ayutthaya_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
        [USER, idem, 50, 1, JSON.stringify(outcome)],
      );
    const outcome = JSON.parse(
      JSON.stringify(ayutthayaWalletOutcome(sampleSession(), config)),
    ) as Record<string, unknown>;
    const cases: Array<[string, Record<string, unknown>]> = [
      ["pay above cap", { ...outcome, pay: 2001 }],
      ["pay negative", { ...outcome, pay: -0.5 }],
      ["pay as text", { ...outcome, pay: "1" }],
      ["spins missing", { pay: 1 }],
      ["empty spins", { ...outcome, spins: [] }],
      [
        "nine spins",
        {
          ...outcome,
          spins: Array.from({ length: 9 }, () => (outcome.spins as unknown[])[0]),
        },
      ],
      [
        "unknown symbol",
        (() => {
          const clone = JSON.parse(JSON.stringify(outcome)) as Record<
            string,
            unknown
          >;
          (
            (clone.spins as Record<string, unknown>[])[0].grid as string[][]
          )[0][0] = "dragon";
          return clone;
        })(),
      ],
      [
        "reel of two cells",
        (() => {
          const clone = JSON.parse(JSON.stringify(outcome)) as Record<
            string,
            unknown
          >;
          (
            (clone.spins as Record<string, unknown>[])[0].grid as unknown[]
          )[0] = ["J", "Q"];
          return clone;
        })(),
      ],
      [
        "feature multiplier not 1 or 10",
        (() => {
          const clone = JSON.parse(JSON.stringify(outcome)) as Record<
            string,
            unknown
          >;
          (clone.spins as Record<string, unknown>[])[0].featureMult = 5;
          return clone;
        })(),
      ],
      [
        "pay does not match spin slices",
        (() => {
          const clone = JSON.parse(JSON.stringify(outcome)) as Record<
            string,
            unknown
          >;
          (clone.spins as Record<string, unknown>[])[0].pay = 3.5;
          return clone;
        })(),
      ],
    ];
    let i = 0;
    for (const [name, payload] of cases) {
      i += 1;
      await expect(
        settle(payload, `ayutthaya_outcome_${String(i).padStart(4, "0")}`),
        name,
      ).rejects.toThrow(/INVALID_OUTCOME/);
    }
    // Balance untouched by every rejected outcome.
    const wallet = await db.query(
      `select balance_points from tcg_wallets where user_id='${USER}'`,
    );
    expect(Number((wallet.rows[0] as { balance_points: number }).balance_points)).toBe(
      1000,
    );
    await db.close();
  });

  test("settle is reachable for service_role only; admin config is admin-only and audited", async () => {
    const db = await database({ enabled: false });
    await db.exec("set role authenticated");
    await expect(
      db.query(
        "select public.tcg_ayutthaya_settle($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb)",
        [USER, "ayutthaya_perm_0001", 50, 1, "{}"],
      ),
    ).rejects.toThrow(/permission denied/i);
    await db.exec("reset role");

    // Non-admin cannot change the config.
    await db.exec(`set test.uid = '${USER}'`);
    await db.exec("set role authenticated");
    await expect(
      db.query(
        "select public.tcg_admin_ayutthaya_config($1::integer,$2::boolean,$3::integer,$4::integer)",
        [1, true, 500, 100],
      ),
    ).rejects.toThrow(/FORBIDDEN/);
    await db.exec("reset role");

    // Admin change bumps the revision and writes an immutable audit row.
    await db.exec("set test.admin = '1'");
    await db.exec(`set test.uid = '${USER}'`);
    await db.exec("set role authenticated");
    const changed = await db.query(
      "select public.tcg_admin_ayutthaya_config($1::integer,$2::boolean,$3::integer,$4::integer) as data",
      [1, true, 200, 95],
    );
    await db.exec("reset role");
    const cfg = (changed.rows[0] as { data: Record<string, unknown> }).data;
    expect(cfg.revision).toBe(2);
    expect(cfg.enabled).toBe(true);
    expect(cfg.max_stake).toBe(200);
    expect(cfg.payout_percent).toBe(95);
    const audit = await db.query(
      "select before_config,after_config from tcg_ayutthaya_config_audit",
    );
    expect(audit.rows.length).toBe(1);
    const row = audit.rows[0] as {
      before_config: { enabled: boolean };
      after_config: { payout_percent: number };
    };
    expect(row.before_config.enabled).toBe(false);
    expect(row.after_config.payout_percent).toBe(95);
    // Stale revision is refused.
    await db.exec("set test.admin = '1'");
    await expect(
      db.query(
        "select public.tcg_admin_ayutthaya_config($1::integer,$2::boolean,$3::integer,$4::integer)",
        [1, true, 500, 100],
      ),
    ).rejects.toThrow(/CONFIG_CHANGED/);
    await db.close();
  });

  test("the RPC whitelist matches the client BETS and the migration ships disabled", async () => {
    const db = await database({ enabled: false });
    const cfg = await db.query("select enabled,revision from tcg_ayutthaya_config");
    expect(cfg.rows[0]).toEqual({ enabled: false, revision: 1 });
    expect([...BETS]).toEqual([10, 20, 50, 100, 200, 500]);
    await db.close();
  });
});

describe("Ayutthaya route contract", () => {
  const req = (body: unknown) =>
    new Request("http://localhost/api/games/ayutthaya", {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    });

  test("malformed bodies are rejected before any money path", async () => {
    expect((await POST(req("not json"))).status).toBe(400);
    expect((await POST(req(null))).status).toBe(400);
    expect(
      (await POST(req({ idem: "ayutthaya_request_01", bet: 50, revision: 1, seed: 1 })))
        .status,
    ).toBe(400);
  });

  test("a valid body without a session token cannot settle", async () => {
    const response = await POST(
      req({ idem: "ayutthaya_request_01", bet: 50, revision: 1 }),
    );
    expect(response.status).toBe(401);
  });
});
