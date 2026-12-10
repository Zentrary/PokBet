import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";

export const USER = "00000000-0000-4000-8000-000000000001";

// Reproduces the legacy dependencies, then executes the REAL Angpao claim
// lifecycle migration and (optionally) the REAL Task 1 idempotency/ledger
// migration. No live database access; the provider is mocked per test.
export async function database(options: { hardened?: boolean } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users values('${USER}');
    create table public.tcg_profiles(id uuid primary key references auth.users(id),username text,status text);
    insert into public.tcg_profiles values('${USER}','tester','active');
    create table public.tcg_wallets(
      user_id uuid primary key references auth.users(id),
      balance_points bigint not null default 0,
      lifetime_topped_up bigint not null default 0,
      updated_at timestamptz default now());
    insert into public.tcg_wallets(user_id,balance_points) values('${USER}',1000);
    create table public.tcg_topups(
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null, ref_code text, username_snapshot text,
      amount_thb numeric(12,2), points integer, bonus_points integer,
      status text, payment_method text, reviewed_by uuid, reviewed_at timestamptz,
      note text, created_at timestamptz default now());
    create table public.tcg_ledger(
      id bigserial primary key, user_id uuid references auth.users(id),
      delta_points bigint, balance_before bigint, balance_after bigint,
      kind text, ref_type text, ref_id text, idempotency_key text unique,
      note text, actor_id uuid);
    create table public.tcg_notifications(
      id uuid primary key default gen_random_uuid(), user_id uuid, kind text,
      title_th text, title_en text, body_th text, body_en text, link text,
      created_at timestamptz default now());
    create table public.tcg_audit_logs(
      id bigserial primary key, actor_id uuid, actor_role text, action text,
      entity text, entity_id text, before jsonb, after jsonb,
      created_at timestamptz default now());
    create table public.tcg_settings(key text primary key, value jsonb not null, updated_at timestamptz default now());
    create function public.tcg_is_staff() returns boolean language sql as $$ select false $$;
    create function public.tcg_setting_num(p_key text, p_default numeric) returns numeric
      language sql as $$
      select coalesce((select (value #>> '{}')::numeric from public.tcg_settings where key = p_key), p_default) $$;
  `);
  await db.exec(
    readFileSync(
      "supabase/migrations/20261207200000_restore_truemoney_angpao.sql",
      "utf8",
    ),
  );
  if (options.hardened !== false) {
    await db.exec(
      readFileSync(
        "supabase/migrations/20261209150000_idempotency_and_ledger.sql",
        "utf8",
      ),
    );
  }
  await db.exec(`
    update public.tcg_settings set value = '"0812345678"'::jsonb
    where key = 'truemoney_receiver_phone';
  `);
  return db;
}

export function client(db: PGlite): SupabaseClient {
  // HTTP-shaped adapter over real PostgreSQL; only the RPC names the top-up
  // route may call are allowed, and values are ALWAYS bound parameters.
  const allowed = new Set([
    "tcg_angpao_begin_claim",
    "tcg_angpao_complete_claim",
    "tcg_angpao_mark_claim",
    "tcg_idempotency_claim",
    "tcg_idempotency_finish",
  ]);
  return {
    from: (table: string) => {
      if (table !== "tcg_settings") throw new Error("UNEXPECTED_TEST_TABLE");
      const filters: Array<[string, unknown]> = [];
      const query = async () => {
        try {
          const result = await db.query(
            `select value from ${table}${filters.length ? " where " + filters.map(([column], index) => `${column}=$${index + 1}`).join(" and ") : ""}`,
            filters.map(([, value]) => value),
          );
          if (result.rows.length > 1) throw new Error("MULTIPLE_TEST_ROWS");
          return { data: result.rows[0] ?? null, error: null };
        } catch (error) {
          return {
            data: null,
            error: { message: error instanceof Error ? error.message : "unknown" },
          };
        }
      };
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          if (column !== "key") throw new Error("UNEXPECTED_TEST_COLUMN");
          filters.push([column, value]);
          return builder;
        },
        single: query,
        maybeSingle: query,
      };
      return builder;
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (!allowed.has(name)) throw new Error("UNEXPECTED_TEST_RPC");
      const keys = Object.keys(args);
      if (keys.some((key) => !/^p_[a-z_]+$/.test(key)))
        throw new Error("INVALID_TEST_PARAMETER");
      try {
        const sql = `select public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(",")}) as result`;
        const values = keys.map((key) =>
          typeof args[key] === "object" && args[key] !== null
            ? JSON.stringify(args[key])
            : args[key],
        );
        const response = await db.query<{ result: unknown }>(sql, values);
        return { data: response.rows[0].result, error: null };
      } catch (error) {
        return {
          data: null,
          error: { message: error instanceof Error ? error.message : "unknown" },
        };
      }
    },
  } as unknown as SupabaseClient;
}

export type TopupState = {
  balance: number;
  claims: Array<{
    id: string;
    status: string;
    provider_code: string | null;
    points: number | null;
    topup_id: string | null;
  }>;
  ledgerRows: number;
  topupRows: number;
};

export async function state(db: PGlite): Promise<TopupState> {
  const wallet = await db.query<{ balance_points: number }>(
    "select balance_points from tcg_wallets where user_id=$1",
    [USER],
  );
  const claims = await db.query<TopupState["claims"][number]>(
    "select id,status,provider_code,points,topup_id from tcg_angpao_claims where user_id=$1 order by created_at",
    [USER],
  );
  const ledger = await db.query<{ n: number }>(
    "select count(*)::int n from tcg_ledger where user_id=$1",
    [USER],
  );
  const topups = await db.query<{ n: number }>(
    "select count(*)::int n from tcg_topups where user_id=$1",
    [USER],
  );
  return {
    balance: Number(wallet.rows[0].balance_points),
    claims: claims.rows,
    ledgerRows: Number(ledger.rows[0].n),
    topupRows: Number(topups.rows[0].n),
  };
}

export function storageKey(userId: string, key: string): string {
  return `${userId}:topup:truemoney:${key.toLowerCase()}`;
}

export async function idempotencyRow(db: PGlite, key: string) {
  const { rows } = await db.query<{
    status: string;
    response: unknown;
    attempt_id: string;
  }>("select status,response,attempt_id from idempotency_keys where key=$1", [
    storageKey(USER, key),
  ]);
  return rows[0] ?? null;
}
