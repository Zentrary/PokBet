-- Restore the TrueMoney Angpao (อั่งเปา) top-up service.
--
-- 20261207180000 removed it and the product is live again, so the claims table,
-- the claim lifecycle RPCs, the realtime publication, the receiving-wallet
-- setting and its validation all come back. Function bodies are the final
-- hardened revisions (000100 + 000300 + 000400).
--
-- tcg_topups.payment_method, tcg_notify_topup() and the original migrations were
-- never dropped, so they are not recreated here. The receiver-phone check lives
-- in a settings trigger rather than inside the batch settings RPC: same
-- DB-boundary guarantee, and it also covers writes made outside that RPC.
create table if not exists public.tcg_angpao_claims (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.tcg_profiles(id) on delete cascade,
  -- HMAC/SHA-256 fingerprint only. The bearer voucher itself is never stored.
  voucher_fingerprint text not null unique
    check (voucher_fingerprint ~ '^[0-9a-f]{64}$'),
  status text not null default 'processing'
    check (status in ('processing', 'succeeded', 'failed', 'unknown')),
  amount_thb numeric(12,2) check (amount_thb is null or amount_thb > 0),
  points integer check (points is null or points > 0),
  topup_id uuid references public.tcg_topups(id),
  provider_code text,
  provider_request_id text,
  provider_message text,
  resolution_note text,
  attempt_count integer not null default 1 check (attempt_count > 0),
  last_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists tcg_angpao_claims_user_idx
  on public.tcg_angpao_claims (user_id, created_at desc);
create index if not exists tcg_angpao_claims_status_idx
  on public.tcg_angpao_claims (status, created_at desc);

alter table public.tcg_angpao_claims enable row level security;
revoke all on table public.tcg_angpao_claims from public, anon, authenticated;
grant select on table public.tcg_angpao_claims to authenticated;
grant select, insert, update on table public.tcg_angpao_claims to service_role;

drop policy if exists tcg_angpao_claims_read on public.tcg_angpao_claims;
create policy tcg_angpao_claims_read on public.tcg_angpao_claims
  for select to authenticated
  using (user_id = auth.uid() or public.tcg_is_staff());
create or replace function public.tcg_angpao_credit_claim(
  p_claim_id uuid,
  p_amount numeric,
  p_provider_code text,
  p_provider_request_id text,
  p_actor uuid,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_claim public.tcg_angpao_claims;
  v_profile public.tcg_profiles;
  v_wallet public.tcg_wallets;
  v_rate numeric;
  v_points integer;
  v_before bigint;
  v_after bigint;
  v_topup_id uuid;
  v_ref text;
begin
  select * into v_claim
  from public.tcg_angpao_claims
  where id = p_claim_id
  for update;

  if v_claim.id is null then
    raise exception 'CLAIM_NOT_FOUND' using errcode = '22023';
  end if;

  if v_claim.status = 'succeeded' and v_claim.topup_id is not null then
    select balance_points into v_after from public.tcg_wallets where user_id = v_claim.user_id;
    return jsonb_build_object(
      'ok', true,
      'already_completed', true,
      'claim_id', v_claim.id,
      'topup_id', v_claim.topup_id,
      'amount_thb', v_claim.amount_thb,
      'points', v_claim.points,
      'balance', v_after
    );
  end if;

  if v_claim.status not in ('processing', 'unknown') then
    raise exception 'CLAIM_NOT_CREDITABLE' using errcode = '22023';
  end if;

  -- TrueMoney amounts are decimal baht. Never use a binary float for money.
  if p_amount is null or p_amount <= 0 or p_amount > 1000000
     or p_amount <> trunc(p_amount, 2) then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  select * into v_profile from public.tcg_profiles where id = v_claim.user_id;
  if v_profile.id is null then
    raise exception 'PROFILE_MISSING' using errcode = '22023';
  end if;
  if v_profile.status <> 'active' then
    raise exception 'ACCOUNT_SUSPENDED' using errcode = '42501';
  end if;

  v_rate := greatest(public.tcg_setting_num('exchange_rate_baht_per_point', 1), 0.0001);
  v_points := floor(p_amount / v_rate)::integer;
  if v_points <= 0 then
    raise exception 'INVALID_AMOUNT' using errcode = '22023';
  end if;

  select * into v_wallet
  from public.tcg_wallets
  where user_id = v_claim.user_id
  for update;

  if v_wallet.user_id is null then
    raise exception 'WALLET_MISSING' using errcode = '22023';
  end if;

  v_before := v_wallet.balance_points;
  v_after := v_before + v_points;
  v_ref := 'TM' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  update public.tcg_wallets
  set balance_points = v_after,
      lifetime_topped_up = lifetime_topped_up + floor(p_amount)::bigint,
      updated_at = now()
  where user_id = v_claim.user_id;

  insert into public.tcg_topups (
    user_id, ref_code, username_snapshot, amount_thb, points, bonus_points,
    status, payment_method, reviewed_by, reviewed_at, note
  ) values (
    v_claim.user_id,
    v_ref,
    v_profile.username,
    p_amount,
    v_points,
    0,
    'approved',
    'truemoney',
    p_actor,
    now(),
    coalesce(p_note, 'TrueMoney Angpao auto top-up')
  )
  returning id into v_topup_id;

  insert into public.tcg_ledger (
    user_id, delta_points, balance_before, balance_after, kind,
    ref_type, ref_id, idempotency_key, note, actor_id
  ) values (
    v_claim.user_id,
    v_points,
    v_before,
    v_after,
    'topup',
    'truemoney_angpao',
    v_claim.id::text,
    'angpao:' || v_claim.id::text,
    'TrueMoney Angpao ' || p_amount || ' THB (' || v_ref || ')',
    p_actor
  );

  insert into public.tcg_notifications (
    user_id, kind, title_th, title_en, body_th, body_en, link
  ) values (
    v_claim.user_id,
    'topup',
    'เติมพอยต์สำเร็จ',
    'Top-up approved',
    'ได้รับ ' || v_points || ' พอยต์จาก TrueMoney Angpao',
    'You received ' || v_points || ' points from TrueMoney Angpao.',
    '/account/topup'
  );

  update public.tcg_angpao_claims
  set status = 'succeeded',
      amount_thb = p_amount,
      points = v_points,
      topup_id = v_topup_id,
      provider_code = coalesce(p_provider_code, provider_code),
      provider_request_id = coalesce(p_provider_request_id, provider_request_id),
      resolution_note = coalesce(p_note, resolution_note),
      updated_at = now(),
      completed_at = now()
  where id = v_claim.id;

  insert into public.tcg_audit_logs (
    actor_id, actor_role, action, entity, entity_id, before, after
  ) values (
    p_actor,
    case when p_actor is null then 'system' else 'staff' end,
    'truemoney_topup_credit',
    'angpao_claim',
    v_claim.id::text,
    to_jsonb(v_claim),
    jsonb_build_object(
      'amount_thb', p_amount,
      'points', v_points,
      'balance_after', v_after,
      'topup_id', v_topup_id
    )
  );

  return jsonb_build_object(
    'ok', true,
    'claim_id', v_claim.id,
    'topup_id', v_topup_id,
    'amount_thb', p_amount,
    'points', v_points,
    'balance', v_after
  );
end;
$function$;
create or replace function public.tcg_angpao_complete_claim(
  p_claim_id uuid,
  p_amount numeric,
  p_provider_code text,
  p_provider_request_id text
)
returns jsonb
language sql
security definer
set search_path to 'public', 'pg_temp'
as $function$
  select public.tcg_angpao_credit_claim(
    p_claim_id,
    p_amount,
    p_provider_code,
    p_provider_request_id,
    null,
    null
  );
$function$;
create or replace function public.tcg_angpao_begin_claim(
  p_user uuid,
  p_fingerprint text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_profile public.tcg_profiles;
  v_existing public.tcg_angpao_claims;
  v_id uuid;
  v_attempts integer;
begin
  if p_user is null or p_fingerprint is null
     or p_fingerprint !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_CLAIM' using errcode = '22023';
  end if;

  select * into v_profile from public.tcg_profiles where id = p_user;
  if v_profile.id is null then
    raise exception 'PROFILE_MISSING' using errcode = '22023';
  end if;
  if v_profile.status <> 'active' then
    raise exception 'ACCOUNT_SUSPENDED' using errcode = '42501';
  end if;

  select coalesce(sum(attempt_count), 0)::integer into v_attempts
  from public.tcg_angpao_claims
  where user_id = p_user
    and last_attempt_at > now() - interval '1 hour';

  select * into v_existing
  from public.tcg_angpao_claims
  where voucher_fingerprint = p_fingerprint;

  if v_existing.id is not null then
    if v_existing.user_id <> p_user then
      return jsonb_build_object('ok', false, 'code', 'VOUCHER_UNAVAILABLE');
    end if;

    if v_existing.status = 'succeeded' then
      return jsonb_build_object(
        'ok', true,
        'already_completed', true,
        'claim_id', v_existing.id,
        'amount_thb', v_existing.amount_thb,
        'points', v_existing.points,
        'topup_id', v_existing.topup_id
      );
    end if;

    if v_existing.status = 'processing' then
      return jsonb_build_object('ok', false, 'code', 'CLAIM_IN_PROGRESS');
    end if;

    if v_existing.status = 'unknown' then
      return jsonb_build_object('ok', false, 'code', 'CLAIM_OUTCOME_UNKNOWN');
    end if;

    if v_existing.provider_code in ('RATE_LIMITED', 'EXTERNAL_SERVER_ERROR', 'CLAIM_FAILED')
       and v_existing.last_attempt_at < now() - interval '30 seconds' then
      if v_attempts >= 5 then
        return jsonb_build_object('ok', false, 'code', 'TOPUP_RATE_LIMIT');
      end if;

      update public.tcg_angpao_claims
      set status = 'processing',
          provider_code = null,
          provider_request_id = null,
          provider_message = null,
          resolution_note = null,
          amount_thb = null,
          points = null,
          attempt_count = attempt_count + 1,
          last_attempt_at = now(),
          updated_at = now(),
          completed_at = null
      where id = v_existing.id
      returning id into v_id;

      return jsonb_build_object('ok', true, 'claim_id', v_id, 'retry', true);
    end if;

    return jsonb_build_object(
      'ok', false,
      'code', 'VOUCHER_NOT_ACCEPTED',
      'provider_code', v_existing.provider_code
    );
  end if;

  if v_attempts >= 5 then
    return jsonb_build_object('ok', false, 'code', 'TOPUP_RATE_LIMIT');
  end if;

  begin
    insert into public.tcg_angpao_claims (user_id, voucher_fingerprint)
    values (p_user, p_fingerprint)
    returning id into v_id;
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'code', 'CLAIM_IN_PROGRESS');
  end;

  return jsonb_build_object('ok', true, 'claim_id', v_id);
end;
$function$;
create or replace function public.tcg_angpao_mark_claim(
  p_claim_id uuid,
  p_status text,
  p_provider_code text,
  p_provider_message text,
  p_provider_request_id text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_claim public.tcg_angpao_claims;
begin
  if p_status not in ('failed', 'unknown') then
    raise exception 'INVALID_CLAIM_STATUS' using errcode = '22023';
  end if;

  select * into v_claim
  from public.tcg_angpao_claims
  where id = p_claim_id
  for update;

  if v_claim.id is null then
    raise exception 'CLAIM_NOT_FOUND' using errcode = '22023';
  end if;

  if v_claim.status = 'succeeded' then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;

  -- If staff closed a stale claim but the provider later proves the redeem
  -- succeeded, reopen it instead of leaving money without a matching credit.
  if v_claim.status = 'failed'
     and v_claim.provider_code = 'ADMIN_REJECTED'
     and p_status = 'unknown' then
    update public.tcg_angpao_claims
    set status = 'unknown',
        provider_code = left(p_provider_code, 80),
        provider_message = left(p_provider_message, 500),
        provider_request_id = left(p_provider_request_id, 120),
        resolution_note = concat_ws(' | ', resolution_note, 'Reopened after provider response'),
        updated_at = now(),
        completed_at = null
    where id = v_claim.id;

    return jsonb_build_object('ok', true, 'status', 'unknown', 'reopened', true);
  end if;

  if v_claim.status <> 'processing' then
    return jsonb_build_object('ok', false, 'code', 'CLAIM_NOT_PROCESSING');
  end if;

  update public.tcg_angpao_claims
  set status = p_status,
      provider_code = left(p_provider_code, 80),
      provider_message = left(p_provider_message, 500),
      provider_request_id = left(p_provider_request_id, 120),
      updated_at = now(),
      completed_at = case when p_status = 'failed' then now() else completed_at end
  where id = v_claim.id;

  return jsonb_build_object('ok', true, 'status', p_status);
end;
$function$;
create or replace function public.tcg_admin_resolve_angpao_claim(
  p_claim_id uuid,
  p_amount numeric,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_status text;
  v_updated_at timestamptz;
begin
  if not public.tcg_is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_note is null or char_length(trim(p_note)) < 5 then
    raise exception 'NOTE_REQUIRED' using errcode = '22023';
  end if;

  select status, updated_at into v_status, v_updated_at
  from public.tcg_angpao_claims
  where id = p_claim_id;

  if v_status is null then
    raise exception 'CLAIM_NOT_FOUND' using errcode = '22023';
  end if;
  if v_status = 'processing' and v_updated_at > now() - interval '5 minutes' then
    raise exception 'CLAIM_STILL_PROCESSING' using errcode = '22023';
  end if;

  return public.tcg_angpao_credit_claim(
    p_claim_id,
    p_amount,
    'ADMIN_VERIFIED',
    null,
    auth.uid(),
    trim(p_note)
  );
end;
$function$;
create or replace function public.tcg_admin_reject_angpao_claim(
  p_claim_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_claim public.tcg_angpao_claims;
begin
  if not public.tcg_is_staff() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 5 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_claim
  from public.tcg_angpao_claims
  where id = p_claim_id
  for update;

  if v_claim.id is null then
    raise exception 'CLAIM_NOT_FOUND' using errcode = '22023';
  end if;
  if v_claim.status = 'succeeded' then
    raise exception 'CLAIM_ALREADY_CREDITED' using errcode = '22023';
  end if;
  if v_claim.status = 'failed' then
    return jsonb_build_object('ok', true, 'already_completed', true);
  end if;
  if v_claim.status = 'processing'
     and v_claim.updated_at > now() - interval '5 minutes' then
    raise exception 'CLAIM_STILL_PROCESSING' using errcode = '22023';
  end if;

  update public.tcg_angpao_claims
  set status = 'failed',
      provider_code = 'ADMIN_REJECTED',
      resolution_note = trim(p_reason),
      updated_at = now(),
      completed_at = now()
  where id = v_claim.id;

  insert into public.tcg_audit_logs (
    actor_id, actor_role, action, entity, entity_id, before, after
  ) values (
    auth.uid(),
    'staff',
    'truemoney_topup_reject',
    'angpao_claim',
    v_claim.id::text,
    to_jsonb(v_claim),
    jsonb_build_object('reason', trim(p_reason))
  );

  return jsonb_build_object('ok', true, 'status', 'failed');
end;
$function$;
revoke all on function public.tcg_angpao_begin_claim(uuid, text) from public, anon, authenticated;
revoke all on function public.tcg_angpao_credit_claim(uuid, numeric, text, text, uuid, text) from public, anon, authenticated;
revoke all on function public.tcg_angpao_complete_claim(uuid, numeric, text, text) from public, anon, authenticated;
revoke all on function public.tcg_angpao_mark_claim(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.tcg_admin_resolve_angpao_claim(uuid, numeric, text) from public, anon;
revoke all on function public.tcg_admin_reject_angpao_claim(uuid, text) from public, anon;

grant execute on function public.tcg_angpao_begin_claim(uuid, text) to service_role;
grant execute on function public.tcg_angpao_credit_claim(uuid, numeric, text, text, uuid, text) to service_role;
grant execute on function public.tcg_angpao_complete_claim(uuid, numeric, text, text) to service_role;
grant execute on function public.tcg_angpao_mark_claim(uuid, text, text, text, text) to service_role;
grant execute on function public.tcg_admin_resolve_angpao_claim(uuid, numeric, text) to authenticated, service_role;
grant execute on function public.tcg_admin_reject_angpao_claim(uuid, text) to authenticated, service_role;
-- Let customers and staff see TrueMoney claim status changes without polling.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'tcg_angpao_claims'
    ) then
      alter publication supabase_realtime add table public.tcg_angpao_claims;
    end if;
  end if;
end $$;
-- The TrueMoney receiving wallet is an operational setting, not a secret.
insert into public.tcg_settings (key, value, updated_at)
values ('truemoney_receiver_phone', '""'::jsonb, now())
on conflict (key) do nothing;

create or replace function public.tcg_validate_truemoney_settings()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.key = 'truemoney_receiver_phone' then
    if jsonb_typeof(new.value) is distinct from 'string'
       or (
         (new.value #>> '{}') <> ''
         and (new.value #>> '{}') !~ '^0[0-9]{9}$'
       ) then
      raise exception 'TRUEMONEY_PHONE_MUST_BE_10_DIGITS_STARTING_WITH_0' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists tcg_validate_truemoney_settings on public.tcg_settings;
create trigger tcg_validate_truemoney_settings
  before insert or update of key, value on public.tcg_settings
  for each row execute function public.tcg_validate_truemoney_settings();
