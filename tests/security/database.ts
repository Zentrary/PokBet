import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export const CUSTOMER = "00000000-0000-4000-8000-000000000001";
export const OTHER = "00000000-0000-4000-8000-000000000002";
export const STAFF = "00000000-0000-4000-8000-000000000003";
export const STAFF2 = "00000000-0000-4000-8000-000000000004";
export const PAYOUT = "10000000-0000-4000-8000-000000000001";
export const TOPUP = "20000000-0000-4000-8000-000000000001";

// Minimal legacy dependencies. Tests execute the complete, unmodified production
// migrations, including real grants, RLS, triggers and the new payout functions.
// Legacy money functions are fixtures; no external Auth/Storage/bank is called.
export async function securityDatabase() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid',true),'')::uuid $$;
    create function storage.foldername(text) returns text[] language sql immutable as $$
      select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;
    grant usage on schema public,auth,storage to anon,authenticated,service_role;
    create table tcg_profiles(id uuid primary key,username text,role text,status text,
      created_at timestamptz default now(),adult_confirmed_at timestamptz,
      display_name text,avatar_url text,first_name text,last_name text,nickname text,
      age integer,phone text,locale text,updated_at timestamptz);
    insert into tcg_profiles(id,username,role,status) values
      ('${CUSTOMER}','customer','customer','active'),('${OTHER}','other','customer','active'),
      ('${STAFF}','staff','staff','active'),('${STAFF2}','staff2','staff','active');
    create function tcg_is_admin() returns boolean language sql stable security definer set search_path=public as $$
      select exists(select 1 from tcg_profiles where id=auth.uid() and role='admin' and status='active') $$;
    create function tcg_is_staff() returns boolean language sql stable security definer set search_path=public as $$
      select exists(select 1 from tcg_profiles where id=auth.uid() and role in ('staff','admin') and status='active') $$;
    alter table tcg_profiles enable row level security;
    create policy self_read on tcg_profiles for select to authenticated using(id=auth.uid());
    create policy self_update on tcg_profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
    grant select,update on tcg_profiles to authenticated;
    grant update(role) on tcg_profiles to authenticated;
    create function tcg_guard_profile_update() returns trigger language plpgsql security definer as $$begin return new; end$$;
    create trigger tcg_profiles_guard before update on tcg_profiles for each row execute function tcg_guard_profile_update();
    create function tcg_resolve_email(text) returns text language sql security definer as $$select 'fixture@example.invalid'::text$$;
    create function tcg_setting_text(text,text default '') returns text language sql security definer as $$select $2$$;
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table storage.objects enable row level security;
    grant select,insert,update,delete on storage.objects to authenticated;
    create policy "site-assets public read" on storage.objects for select using(bucket_id='site-assets');
    create policy "site-assets avatars user write" on storage.objects for all to authenticated
      using(bucket_id='site-assets' and name like 'avatars/%') with check(bucket_id='site-assets' and name like 'avatars/%');
    create table tcg_topups(id uuid primary key,user_id uuid,status text,bonus_points int,points int,payment_method text,slip_path text);
    insert into tcg_topups values('${TOPUP}','${CUSTOMER}','pending',0,20,'promptpay','${CUSTOMER}/slip.jpg');
    insert into storage.objects(bucket_id,name) values('slips','${CUSTOMER}/slip.jpg');
    create function tcg_create_topup(p_amount numeric,p_bonus integer default 0) returns jsonb language plpgsql security definer as $$
      begin
        if not exists(select 1 from tcg_profiles where id=auth.uid() and status='active') then raise exception 'ACCOUNT_SUSPENDED'; end if;
        return jsonb_build_object('points',p_amount,'bonus_points',p_bonus);
      end $$;
    create function tcg_approve_topup(p_topup_id uuid,p_note text default null) returns jsonb language sql security definer as $$
      select jsonb_build_object('credited',points+bonus_points) from tcg_topups where id=p_topup_id $$;
    create table tcg_withdrawals(id uuid primary key,user_id uuid,ref_code text,points_spent integer,
      amount_thb numeric,receive_thb numeric,status text constraint tcg_withdrawals_status_check
      check(status in ('pending','paid','rejected','cancelled')),slip_path text,admin_note text,
      reviewed_by uuid,reviewed_at timestamptz,paid_at timestamptz);
    insert into tcg_withdrawals values('${PAYOUT}','${CUSTOMER}','TEST-WD',100,100,100,'pending',null,null,null,null,null);
    create table tcg_idempotency(user_id uuid,scope text,idem_key text,response jsonb);
    create function tcg_request_withdrawal(p_points integer,p_bank text,p_account_no text,p_account_name text,p_idem text)
    returns jsonb language sql security definer as $$ select '{"ok":true}'::jsonb $$;
    create function tcg_admin_pay_withdrawal(p_id uuid,p_slip_path text,p_note text) returns jsonb language sql as $$select '{}'::jsonb$$;
    create function tcg_admin_withdrawal_stats_core() returns jsonb language sql as $$select '{}'::jsonb$$;
    create table tcg_audit_logs(actor_id uuid,actor_role text,action text,entity text,entity_id text,before jsonb,after jsonb);
    create table tcg_notifications(user_id uuid,kind text,title_th text,title_en text,body_th text,body_en text,link text);
    -- Match the existing pending-only cancellation/refund boundary without a bank.
    create function tcg_cancel_withdrawal(p_id uuid) returns jsonb language plpgsql security definer as $$
      declare r tcg_withdrawals; begin
        select * into r from tcg_withdrawals where id=p_id for update;
        if r.user_id is distinct from auth.uid() then raise exception 'NOT_FOUND'; end if;
        if r.status<>'pending' then raise exception 'BAD_STATUS'; end if;
        update tcg_withdrawals set status='cancelled' where id=p_id;
        return '{"ok":true}'::jsonb;
      end $$;
  `);
  for (const file of [
    "20261209160000_urgent_account_security.sql",
    "20261209161000_withdrawal_processing_guard.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  return db;
}

export async function asUser(db: PGlite, id: string, role = "authenticated") {
  await db.exec(
    `reset role; select set_config('test.uid','${id}',false); set role ${role};`,
  );
}
