import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export const USER = "00000000-0000-4000-8000-000000000001";
export const OTHER = "00000000-0000-4000-8000-000000000002";

/**
 * Real PG Soft bridge migration over the production schema shape (mirrors
 * tests/ledger/database.ts): roles, auth.uid()/tcg_is_admin() via test GUCs,
 * tcg_wallets, tcg_ledger, and the REAL tcg_payout_points. No live database.
 */
export async function database(
  options: { enabled?: boolean } = {},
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
      "supabase/migrations/20261210140000_pgsoft_wallet.sql",
      "utf8",
    ),
  );
  if (options.enabled !== false)
    await db.exec("update tcg_pgsoft_config set enabled=true");
  return db;
}
