import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import type { SupabaseClient } from "@supabase/supabase-js";

export const USER = "00000000-0000-4000-8000-000000000001";
export const OTHER = "00000000-0000-4000-8000-000000000002";

/**
 * Real Ayutthaya migration over the production schema shape (mirrors
 * tests/ledger/database.ts): roles, auth.uid()/tcg_is_admin() driven by test
 * GUCs, tcg_wallets, tcg_ledger, tcg_game_rounds and the REAL
 * tcg_payout_points. No live database access.
 */
export async function database(
  options: { enabled?: boolean; admin?: boolean } = {},
) {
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
    create function public.tcg_is_admin() returns boolean language sql as $$ select coalesce(current_setting('test.admin',true)='1',false) $$;
    create function public.tcg_setting_num(text,numeric) returns numeric language sql as $$ select coalesce(nullif(current_setting('test.limit',true),'')::numeric,$2) $$;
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
  await db.exec(
    readFileSync(
      "supabase/migrations/20261210090000_ayutthaya_gold_wallet.sql",
      "utf8",
    ),
  );
  if (options.enabled !== false)
    await db.exec("update tcg_ayutthaya_config set enabled=true");
  if (options.admin) await db.exec("set test.admin = '1'");
  return db;
}

/** Minimal HTTP-shaped adapter for route-level settlement tests. */
export function client(db: PGlite): SupabaseClient {
  const allowed = new Set(["tcg_ayutthaya_settle"]);
  return {
    from: (table: string) => {
      if (!["tcg_game_rounds", "tcg_ayutthaya_config"].includes(table))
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
      if (!allowed.has(name)) return { data: null, error: { message: "UNEXPECTED_TEST_RPC" } };
      try {
        const result = await db.query(
          `select public.${name}($1::uuid,$2::text,$3::bigint,$4::integer,$5::jsonb) as data`,
          [
            args.p_uid,
            args.p_idem,
            args.p_bet,
            args.p_revision,
            JSON.stringify(args.p_outcome ?? null),
          ],
        );
        return { data: (result.rows[0] as { data: unknown }).data, error: null };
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
