import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";

export const USER = "00000000-0000-4000-8000-000000000001";
export const OTHER = "00000000-0000-4000-8000-000000000002";
export const KEY = "11111111-1111-4111-8111-111111111111";
export const migration = readFileSync(
  "supabase/migrations/20261209150000_idempotency_and_ledger.sql",
  "utf8",
);

// This fixture reproduces the dependencies, then executes the REAL payout and
// settlement functions and the entire new migration. No live database access.
export async function database(options: { hardened?: boolean } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    create table auth.users(id uuid primary key);
    insert into auth.users values('${USER}'),('${OTHER}');
    create table public.tcg_profiles(id uuid primary key,status text,age integer);
    insert into public.tcg_profiles values('${USER}','active',25),('${OTHER}','active',25);
    create table public.tcg_wallets(user_id uuid primary key references auth.users(id),balance_points bigint not null default 0,updated_at timestamptz default now());
    insert into public.tcg_wallets(user_id,balance_points) values('${USER}',1000),('${OTHER}',1000);
    create table public.tcg_ledger(id bigserial primary key,user_id uuid references auth.users(id),delta_points bigint,balance_before bigint,balance_after bigint,kind text,ref_type text,ref_id text,idempotency_key text unique,note text,actor_id uuid);
    create table public.tcg_game_rounds(id uuid primary key,user_id uuid,game text constraint tcg_game_rounds_game_check check(game in ('tome')),idempotency_key text,stake_value bigint,points_in bigint,payout_points bigint,payout_value bigint,won boolean,detail jsonb,created_at timestamptz default now(),unique(user_id,game,idempotency_key));
    create function public.tcg_is_admin() returns boolean language sql as $$ select false $$;
    create function public.tcg_setting_num(text,numeric) returns numeric language sql as $$ select 300::numeric $$;
  `);
  const common = readFileSync(
    "supabase/migrations/20261130000400_game_system_stake.sql",
    "utf8",
  );
  const start = common.indexOf(
    "create or replace function public.tcg_payout_points(",
  );
  await db.exec(
    common.slice(
      start,
      common.indexOf("end $function$;", start) + "end $function$;".length,
    ),
  );
  for (const name of [
    "20261209130000_aztec_wallet.sql",
    "20261209140000_solara_wallet.sql",
  ]) {
    await db.exec(readFileSync(`supabase/migrations/${name}`, "utf8"));
  }
  if (options.hardened !== false) await db.exec(migration);
  await db.exec(
    "update tcg_aztec_config set enabled=true; update tcg_solara_config set enabled=true;",
  );
  return db;
}

export function client(db: PGlite): SupabaseClient {
  // An HTTP-shaped adapter over real PostgreSQL; only the public RPC names
  // under test are allowed, and values are ALWAYS bound parameters.
  const allowed = new Set([
    "tcg_aztec_settle",
    "tcg_solara_settle",
    "tcg_idempotency_claim",
    "tcg_idempotency_finish",
    "tcg_slot_settle_idempotent",
    "tcg_post_ledger",
    "tcg_adjust_wallet_atomic",
  ]);
  return {
    from: (table: string) => {
      if (
        !["tcg_game_rounds", "tcg_aztec_config", "tcg_solara_config"].includes(
          table,
        )
      )
        throw new Error("UNEXPECTED_TEST_TABLE");
      const filters: Array<[string, unknown]> = [];
      const query = async () => {
        try {
          const result = await db.query(
            `select * from ${table}${filters.length ? " where " + filters.map(([column], index) => `${column}=$${index + 1}`).join(" and ") : ""}`,
            filters.map(([, value]) => value),
          );
          if (result.rows.length > 1) throw new Error("MULTIPLE_TEST_ROWS");
          return { data: result.rows[0] ?? null, error: null };
        } catch (error) {
          return {
            data: null,
            error: {
              message: error instanceof Error ? error.message : "unknown",
            },
          };
        }
      };
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => {
          if (!["id", "user_id", "game", "idempotency_key"].includes(column))
            throw new Error("UNEXPECTED_TEST_COLUMN");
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
          error: {
            message: error instanceof Error ? error.message : "unknown",
          },
        };
      }
    },
  } as unknown as SupabaseClient;
}

export async function wallet(db: PGlite) {
  const { rows } = await db.query<{ balance_points: number; version: number }>(
    "select balance_points,version from tcg_wallets where user_id=$1",
    [USER],
  );
  return {
    balance: Number(rows[0].balance_points),
    version: Number(rows[0].version),
  };
}
