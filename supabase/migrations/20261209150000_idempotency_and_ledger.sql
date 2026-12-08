-- Task 1 foundation. POINTS, not THB. No balances/settings are reset or converted.
-- Requires existing public.tcg_wallets / public.tcg_ledger and auth.users.
begin;

create table public.ledger_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id),
  code text not null unique,
  kind text not null check (kind in ('player','house')),
  currency text not null default 'POINTS' check (currency = 'POINTS'),
  created_at timestamptz not null default now(),
  check ((kind='player' and user_id is not null and id=user_id) or (kind='house' and user_id is null))
);
-- A ledger account, NOT an auth user. Never borrow an administrator/player identity.
insert into public.ledger_accounts(id,code,kind)
values ('7394baba-a5e6-4c4f-9c43-8d45554cfa01','house:points','house');

create table public.ledger_transactions (
  id uuid primary key,
  entries jsonb not null,
  source_ledger_id bigint unique,
  created_at timestamptz not null default now()
);
create table public.ledger_entries (
  id bigserial primary key,
  tx_id uuid not null references public.ledger_transactions(id),
  account_id uuid not null references public.ledger_accounts(id),
  direction text not null check (direction in ('debit','credit')),
  amount numeric(20,6) not null check (amount > 0),
  currency text not null default 'POINTS' check (currency='POINTS'),
  ref_type text not null,
  ref_id text not null,
  created_at timestamptz not null default now()
);
create unique index ledger_entries_tx_account_dir_uniq on public.ledger_entries(tx_id,account_id,direction);
create index ledger_entries_account_created_idx on public.ledger_entries(account_id,created_at desc);

create table public.idempotency_keys (
  key text primary key,
  owner_id uuid not null references auth.users(id),
  scope text not null,
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','completed','failed')),
  attempt_id uuid not null default gen_random_uuid(),
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '24 hours'
);
create index idempotency_keys_expires_idx on public.idempotency_keys(expires_at);
-- expires_at is metadata, NOT permission to reuse/delete a financial key. Completed
-- responses remain durable. An abandoned pending attempt needs domain reconciliation.

alter table public.ledger_accounts enable row level security;
alter table public.ledger_transactions enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.idempotency_keys enable row level security;
create policy "own accounts read" on public.ledger_accounts for select to authenticated using (auth.uid()=user_id);
create policy "own entries read" on public.ledger_entries for select to authenticated using (
  exists(select 1 from public.ledger_accounts a where a.id=account_id and a.user_id=auth.uid())
);
revoke all on public.ledger_accounts,public.ledger_transactions,public.ledger_entries,public.idempotency_keys from public,anon,authenticated,service_role;
grant select on public.ledger_accounts,public.ledger_entries to authenticated;
grant select on public.ledger_accounts,public.ledger_transactions,public.ledger_entries,public.idempotency_keys to service_role;
revoke all on sequence public.ledger_entries_id_seq from public,anon,authenticated,service_role;

create function public.tcg_ledger_immutable() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin raise exception 'LEDGER_APPEND_ONLY'; end $$;
create trigger ledger_entries_immutable before update or delete or truncate on public.ledger_entries for each statement execute function public.tcg_ledger_immutable();
create trigger ledger_transactions_immutable before update or delete or truncate on public.ledger_transactions for each statement execute function public.tcg_ledger_immutable();
create trigger ledger_accounts_immutable before update or delete or truncate on public.ledger_accounts for each statement execute function public.tcg_ledger_immutable();

create function public.tcg_ledger_balanced() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if (select count(*)<2 or sum(case direction when 'debit' then amount else -amount end)<>0
      from public.ledger_entries where tx_id=new.tx_id) then raise exception 'UNBALANCED_LEDGER'; end if;
  return new;
end $$;
create constraint trigger ledger_entries_balanced after insert on public.ledger_entries
  deferrable initially deferred for each row execute function public.tcg_ledger_balanced();

create function public.tcg_post_ledger(p_entries jsonb,p_source_ledger_id bigint default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare e jsonb; normalized jsonb; old_entries jsonb; tx uuid; aid uuid; val numeric; total numeric:=0;
begin
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 2 and 4 then raise exception 'INVALID_LEDGER'; end if;
  for e in select * from jsonb_array_elements(p_entries) loop
    if jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e->'amount') is distinct from 'number'
      or (e->>'currency') is distinct from 'POINTS' or (e->>'direction') not in ('debit','credit')
      or e->>'direction' is null or coalesce(length(e->>'refType'),0) not between 1 and 100
      or coalesce(length(e->>'refId'),0) not between 1 and 256 then raise exception 'INVALID_LEDGER'; end if;
    if e->>'txId' is null or e->>'accountId' is null then raise exception 'INVALID_LEDGER'; end if;
    if tx is null then tx:=(e->>'txId')::uuid; end if;
    if tx is distinct from (e->>'txId')::uuid then raise exception 'MIXED_LEDGER_TRANSACTION'; end if;
    val:=(e->>'amount')::numeric;
    if val<=0 or val>9007199254.740991 or val<>round(val,6) then raise exception 'INVALID_LEDGER_AMOUNT'; end if;
    total:=total+case e->>'direction' when 'debit' then val else -val end;
  end loop;
  if total<>0 then raise exception 'UNBALANCED_LEDGER'; end if;
  if exists(select 1 from jsonb_array_elements(p_entries) x group by x->>'accountId',x->>'direction' having count(*)>1) then raise exception 'DUPLICATE_LEDGER_LEG'; end if;
  select jsonb_agg(jsonb_build_object('txId',x->>'txId','accountId',x->>'accountId','direction',x->>'direction','amount',(x->>'amount')::numeric,'currency',x->>'currency','refType',x->>'refType','refId',x->>'refId') order by x->>'accountId',x->>'direction') into normalized from jsonb_array_elements(p_entries) x;
  perform pg_advisory_xact_lock(hashtextextended('ledger:'||tx::text,0));
  select entries into old_entries from public.ledger_transactions where id=tx;
  if found then
    if old_entries is distinct from normalized then raise exception 'LEDGER_REPLAY_CONFLICT'; end if;
    return jsonb_build_object('ok',true);
  end if;
  for e in select * from jsonb_array_elements(normalized) loop
    aid:=(e->>'accountId')::uuid;
    if not exists(select 1 from public.ledger_accounts where id=aid) then
      -- Insert a player account only for a real existing auth user.
      insert into public.ledger_accounts(id,user_id,code,kind) values(aid,aid,'user:'||aid::text,'player') on conflict(id) do nothing;
    end if;
  end loop;
  insert into public.ledger_transactions(id,entries,source_ledger_id) values(tx,normalized,p_source_ledger_id);
  insert into public.ledger_entries(tx_id,account_id,direction,amount,currency,ref_type,ref_id)
    select tx,(x->>'accountId')::uuid,x->>'direction',(x->>'amount')::numeric,x->>'currency',x->>'refType',x->>'refId' from jsonb_array_elements(normalized) x;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.tcg_post_ledger(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.tcg_post_ledger(jsonb,bigint) to service_role;

-- New legacy-ledger writes get a balanced shadow journal in THEIR existing
-- transaction. A late failure rolls both journals and the wallet back together.
-- No historical backfill/opening-balance claim is made by this migration.
create function public.tcg_shadow_ledger() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare tx uuid; d text; entries jsonb;
begin
  if new.delta_points=0 then return new; end if;
  if new.balance_after-new.balance_before<>new.delta_points then raise exception 'LEGACY_LEDGER_BALANCE_MISMATCH'; end if;
  tx:=md5('tcg_ledger:'||new.id::text)::uuid;
  d:=case when new.delta_points<0 then 'debit' else 'credit' end;
  entries:=jsonb_build_array(
    jsonb_build_object('txId',tx,'accountId',new.user_id,'direction',d,'amount',abs(new.delta_points::numeric),'currency','POINTS','refType',coalesce(new.ref_type,new.kind),'refId',coalesce(new.ref_id,new.id::text)),
    jsonb_build_object('txId',tx,'accountId','7394baba-a5e6-4c4f-9c43-8d45554cfa01','direction',case d when 'debit' then 'credit' else 'debit' end,'amount',abs(new.delta_points::numeric),'currency','POINTS','refType',coalesce(new.ref_type,new.kind),'refId',coalesce(new.ref_id,new.id::text))
  );
  perform public.tcg_post_ledger(entries,new.id);
  return new;
end $$;
create trigger tcg_ledger_double_entry after insert on public.tcg_ledger for each row execute function public.tcg_shadow_ledger();

alter table public.tcg_wallets add column if not exists version bigint not null default 0;
create function public.tcg_wallet_version() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.user_id is distinct from old.user_id then raise exception 'WALLET_OWNER_IMMUTABLE'; end if;
  new.version:=old.version+case when new.balance_points is distinct from old.balance_points then 1 else 0 end;
  return new;
end $$;
create trigger tcg_wallet_version before update on public.tcg_wallets for each row execute function public.tcg_wallet_version();

create function public.tcg_adjust_wallet_atomic(p_user_id uuid,p_delta bigint,p_expected_version bigint,p_ref_id text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare bal bigint; ver bigint;
begin
  if p_user_id is null or p_delta is null or p_expected_version is null or p_expected_version<0 or coalesce(length(p_ref_id),0) not between 1 and 256 then raise exception 'INVALID_WALLET_ADJUSTMENT'; end if;
  update public.tcg_wallets set balance_points=balance_points+p_delta,updated_at=now()
    where user_id=p_user_id and version=p_expected_version and balance_points+p_delta>=0
    returning balance_points,version into bal,ver;
  if not found then
    if exists(select 1 from public.tcg_wallets where user_id=p_user_id and version=p_expected_version) then raise exception 'INSUFFICIENT_POINTS'; end if;
    return jsonb_build_object('ok',false,'reason','version_mismatch');
  end if;
  if p_delta<>0 then
    insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,note,actor_id)
      values(p_user_id,p_delta,bal-p_delta,bal,'adjustment','adjustment',p_ref_id,'Atomic versioned adjustment',p_user_id);
  end if;
  return jsonb_build_object('ok',true,'newVersion',ver);
end $$;
revoke all on function public.tcg_adjust_wallet_atomic(uuid,bigint,bigint,text) from public,anon,authenticated;
grant execute on function public.tcg_adjust_wallet_atomic(uuid,bigint,bigint,text) to service_role;

create function public.tcg_idempotency_claim(p_owner_id uuid,p_scope text,p_key text,p_request_hash text) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare storage_key text; row public.idempotency_keys;
begin
  if p_owner_id is null or coalesce(length(p_scope),0) not between 1 and 100
    or p_key is null or p_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_IDEMPOTENCY_KEY'; end if;
  storage_key:=p_owner_id::text||':'||p_scope||':'||lower(p_key);
  insert into public.idempotency_keys(key,owner_id,scope,request_hash) values(storage_key,p_owner_id,p_scope,p_request_hash) on conflict(key) do nothing returning * into row;
  if found then return jsonb_build_object('status','fresh','attemptId',row.attempt_id,'storageKey',storage_key); end if;
  select * into strict row from public.idempotency_keys where key=storage_key for update;
  if row.request_hash<>p_request_hash then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  if row.status='completed' then return jsonb_build_object('status','replayed','result',row.response); end if;
  if row.status='pending' then raise exception 'IDEMPOTENCY_IN_FLIGHT'; end if;
  update public.idempotency_keys set status='pending',attempt_id=gen_random_uuid(),response=null where key=storage_key returning * into row;
  return jsonb_build_object('status','fresh','attemptId',row.attempt_id,'storageKey',storage_key);
end $$;

create function public.tcg_idempotency_finish(p_storage_key text,p_attempt_id uuid,p_response jsonb,p_failed boolean default false) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare row public.idempotency_keys;
begin
  select * into strict row from public.idempotency_keys where key=p_storage_key for update;
  if row.attempt_id is distinct from p_attempt_id then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  if row.status='completed' then
    if not p_failed and row.response is distinct from p_response then raise exception 'IDEMPOTENCY_RESPONSE_CONFLICT'; end if;
    return jsonb_build_object('ok',true);
  end if;
  if row.status<>'pending' then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  update public.idempotency_keys set status=case when p_failed then 'failed' else 'completed' end,response=case when p_failed then null else p_response end where key=p_storage_key;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.tcg_idempotency_claim(uuid,text,text,text),public.tcg_idempotency_finish(text,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.tcg_idempotency_claim(uuid,text,text,text),public.tcg_idempotency_finish(text,uuid,jsonb,boolean) to service_role;
-- A financial callback calls this ONE RPC, including durable response completion.
-- This is the transaction boundary; the TypeScript callback is not a DB transaction.
create function public.tcg_slot_settle_idempotent(p_game text,p_uid uuid,p_idem text,p_bet bigint,p_revision integer,p_outcome jsonb,p_storage_key text,p_attempt_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare row public.idempotency_keys; result jsonb;
begin
  if p_game is null or p_game not in ('aztec','solara') then raise exception 'INVALID_GAME'; end if;
  select * into strict row from public.idempotency_keys where key=p_storage_key for update;
  if row.owner_id is distinct from p_uid or row.scope is distinct from 'spin:'||p_game
    or row.key is distinct from p_uid::text||':spin:'||p_game||':'||lower(p_idem)
    or row.attempt_id is distinct from p_attempt_id then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  if row.status='completed' then return row.response; end if;
  if row.status<>'pending' then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  if p_game='aztec' then result:=public.tcg_aztec_settle(p_uid,p_idem,p_bet,p_revision,p_outcome);
  else result:=public.tcg_solara_settle(p_uid,p_idem,p_bet,p_revision,p_outcome); end if;
  perform public.tcg_idempotency_finish(p_storage_key,p_attempt_id,result,false);
  return result;
end $$;
revoke all on function public.tcg_slot_settle_idempotent(text,uuid,text,bigint,integer,jsonb,text,uuid) from public,anon,authenticated;
grant execute on function public.tcg_slot_settle_idempotent(text,uuid,text,bigint,integer,jsonb,text,uuid) to service_role;

revoke all on function public.tcg_ledger_immutable(),public.tcg_ledger_balanced(),public.tcg_shadow_ledger(),public.tcg_wallet_version() from public,anon,authenticated,service_role;
commit;

/* -- DOWN
-- Run explicitly in a transaction. Never destroy a populated financial journal.
begin;
do $$ begin
  if exists(select 1 from public.ledger_entries) or exists(select 1 from public.idempotency_keys) then
    raise exception 'DOWN_BLOCKED_FINANCIAL_RECORDS_EXIST';
  end if;
end $$;
drop trigger tcg_ledger_double_entry on public.tcg_ledger;
drop trigger tcg_wallet_version on public.tcg_wallets;
drop function public.tcg_shadow_ledger(),public.tcg_wallet_version();
drop function public.tcg_adjust_wallet_atomic(uuid,bigint,bigint,text);
drop function public.tcg_idempotency_claim(uuid,text,text,text),public.tcg_idempotency_finish(text,uuid,jsonb,boolean);
drop function public.tcg_slot_settle_idempotent(text,uuid,text,bigint,integer,jsonb,text,uuid);
drop function public.tcg_post_ledger(jsonb,bigint);
drop table public.idempotency_keys,public.ledger_entries,public.ledger_transactions,public.ledger_accounts;
drop function public.tcg_ledger_immutable(),public.tcg_ledger_balanced();
-- Retain the additive wallet.version column: never remove state other code may now depend on.
commit;
*/
