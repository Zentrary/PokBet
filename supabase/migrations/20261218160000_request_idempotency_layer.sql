-- Request-level idempotency for the server routes (the TrueMoney top-up callback).
--
-- 20261209150000_idempotency_and_ledger.sql never reached the live project, so
-- tcg_idempotency_claim / tcg_idempotency_finish did not exist and withIdempotency()
-- (src/lib/idempotency.ts, used by src/lib/truemoney-topup-server.ts) could not run at all.
--
-- Only the pieces that layer needs are created here. The rest of that migration is deliberately
-- NOT replayed: its ledger tables belong to an old settlement design and its
-- tcg_slot_settle_idempotent() RPC still calls tcg_aztec_settle / tcg_solara_settle, which were
-- dropped with the slot machines.
create table if not exists public.idempotency_keys (
  key text primary key,
  owner_id uuid not null references auth.users(id),
  scope text not null,
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending','completed','failed')),
  attempt_id uuid not null default gen_random_uuid(),
  response jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index if not exists idempotency_keys_expires_idx on public.idempotency_keys(expires_at);
-- expires_at is metadata, NOT permission to reuse or delete a financial key: completed
-- responses stay durable, and an abandoned pending attempt needs domain reconciliation.
alter table public.idempotency_keys enable row level security;
revoke all on public.idempotency_keys from public, anon, authenticated;
grant select on public.idempotency_keys to service_role;

create or replace function public.tcg_idempotency_claim(p_owner_id uuid, p_scope text, p_key text, p_request_hash text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare storage_key text; row public.idempotency_keys;
begin
  if p_owner_id is null or coalesce(length(p_scope),0) not between 1 and 100
    or p_key is null or p_key !~* '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    or p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then raise exception 'INVALID_IDEMPOTENCY_KEY'; end if;
  storage_key := p_owner_id::text || ':' || p_scope || ':' || lower(p_key);
  insert into public.idempotency_keys(key, owner_id, scope, request_hash)
    values (storage_key, p_owner_id, p_scope, p_request_hash)
    on conflict (key) do nothing
    returning * into row;
  if found then return jsonb_build_object('status','fresh','attemptId',row.attempt_id,'storageKey',storage_key); end if;
  select * into strict row from public.idempotency_keys where key = storage_key for update;
  if row.request_hash <> p_request_hash then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  if row.status = 'completed' then return jsonb_build_object('status','replayed','result',row.response); end if;
  if row.status = 'pending' then raise exception 'IDEMPOTENCY_IN_FLIGHT'; end if;
  update public.idempotency_keys set status = 'pending', attempt_id = gen_random_uuid(), response = null
    where key = storage_key returning * into row;
  return jsonb_build_object('status','fresh','attemptId',row.attempt_id,'storageKey',storage_key);
end $$;

create or replace function public.tcg_idempotency_finish(p_storage_key text, p_attempt_id uuid, p_response jsonb, p_failed boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare row public.idempotency_keys;
begin
  select * into strict row from public.idempotency_keys where key = p_storage_key for update;
  if row.attempt_id is distinct from p_attempt_id then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  if row.status = 'completed' then
    if not p_failed and row.response is distinct from p_response then raise exception 'IDEMPOTENCY_RESPONSE_CONFLICT'; end if;
    return jsonb_build_object('ok',true);
  end if;
  if row.status <> 'pending' then raise exception 'IDEMPOTENCY_ATTEMPT_MISMATCH'; end if;
  update public.idempotency_keys
    set status = case when p_failed then 'failed' else 'completed' end,
        response = case when p_failed then null else p_response end
    where key = p_storage_key;
  return jsonb_build_object('ok',true);
end $$;

revoke all on function public.tcg_idempotency_claim(uuid,text,text,text), public.tcg_idempotency_finish(text,uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.tcg_idempotency_claim(uuid,text,text,text), public.tcg_idempotency_finish(text,uuid,jsonb,boolean) to service_role;
