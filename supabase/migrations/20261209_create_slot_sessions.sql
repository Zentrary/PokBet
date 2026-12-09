-- Aztec Gold is opt-in and remains CLOSED until independent math review.
-- These RPCs are server-only: a player can never credit an arbitrary amount.
create table if not exists public.slot_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  game_slug text not null check (game_slug = 'aztec-gold'),
  balance numeric not null default 0 check (balance >= 0),
  last_spin_at timestamptz,
  state jsonb not null default '{}'::jsonb,
  unique(user_id, game_slug)
);
create table if not exists public.slot_rounds (
  request_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  stake numeric not null check(stake >= 0 and stake <= 200000),
  payout numeric not null check(payout >= 0 and payout <= 50000000),
  status text not null default 'pending' check(status in ('pending','paid')),
  outcome jsonb not null,
  request_hash text not null check(request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  primary key(user_id,request_id)
);
create index if not exists slot_rounds_user_recent on public.slot_rounds(user_id,created_at desc);
alter table public.slot_sessions enable row level security;
alter table public.slot_rounds enable row level security;
create policy slot_sessions_self_read on public.slot_sessions for select to authenticated using(user_id=auth.uid());
create policy slot_rounds_self_read on public.slot_rounds for select to authenticated using(user_id=auth.uid());
revoke all on public.slot_sessions,public.slot_rounds from anon,authenticated;
grant select on public.slot_sessions,public.slot_rounds to authenticated;
grant all on public.slot_sessions,public.slot_rounds to service_role;
insert into public.tcg_settings(key,value) values('aztec_gold_enabled','"0"'::jsonb) on conflict(key) do nothing;

create or replace function public.place_bet(
 amount numeric, p_request_id uuid, p_user_id uuid, p_expected_seq integer, p_outcome jsonb, p_request_hash text
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.slot_sessions; r public.slot_rounds; v_balance bigint; v_payout numeric; v_cap numeric;
begin
 if current_setting('role',true) is distinct from 'service_role' then raise exception 'FORBIDDEN'; end if;
 if not exists(select 1 from public.tcg_settings where key='aztec_gold_enabled' and value in ('"1"'::jsonb,'true'::jsonb)) then raise exception 'GAME_DISABLED'; end if;
 if not exists(select 1 from public.tcg_profiles where id=p_user_id and status='active' and age>=18 and adult_confirmed_at is not null) then raise exception 'ACCOUNT_INELIGIBLE'; end if;
 if amount is null or amount<0 or amount<>trunc(amount) or amount>200000 then raise exception 'INVALID_STAKE'; end if;
 v_payout:=(p_outcome->>'payout')::numeric;
 v_cap:=(p_outcome#>>'{state,capStake}')::numeric;
 if v_payout is null or v_payout<0 or v_payout<>trunc(v_payout) or v_cap is null or v_cap<1 or v_cap>2000 or v_payout>v_cap*25000 then raise exception 'INVALID_AWARD'; end if;
 if (p_outcome->>'cost')::numeric is distinct from amount or (p_outcome#>>'{state,seq}')::integer is distinct from p_expected_seq+1 then raise exception 'INVALID_OUTCOME'; end if;
 insert into public.slot_sessions(user_id,game_slug) values(p_user_id,'aztec-gold') on conflict(user_id,game_slug) do nothing;
 select * into s from public.slot_sessions where user_id=p_user_id and game_slug='aztec-gold' for update;
 select * into r from public.slot_rounds where user_id=p_user_id and request_id=p_request_id;
 if found then
  if r.request_hash is distinct from p_request_hash then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  return jsonb_build_object('outcome',r.outcome);
 end if;
 if exists(select 1 from public.slot_rounds where user_id=p_user_id and status='pending') then raise exception 'SETTLEMENT_PENDING'; end if;
 if coalesce((s.state->>'seq')::integer,0)<>p_expected_seq then raise exception 'STALE_SESSION'; end if;
 select balance_points into v_balance from public.tcg_wallets where user_id=p_user_id for update;
 if v_balance is null or v_balance<amount then raise exception 'INSUFFICIENT_POINTS'; end if;
 update public.tcg_wallets set balance_points=v_balance-amount,updated_at=now() where user_id=p_user_id;
 if amount>0 then
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
  values(p_user_id,-amount,v_balance,v_balance-amount,'aztec','slot_round',p_request_id::text,'aztec-gold:bet:'||p_request_id,'Aztec Gold stake',p_user_id);
 end if;
 insert into public.slot_rounds(request_id,user_id,stake,payout,outcome,request_hash) values(p_request_id,p_user_id,amount,v_payout,p_outcome,p_request_hash);
 update public.slot_sessions set balance=v_balance-amount,last_spin_at=now() where id=s.id;
 return jsonb_build_object('outcome',p_outcome);
end $$;

create or replace function public.credit_win(amount numeric,p_request_id uuid,p_user_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare s public.slot_sessions; r public.slot_rounds; v_balance bigint; v_state jsonb; v_outcome jsonb;
begin
 if current_setting('role',true) is distinct from 'service_role' then raise exception 'FORBIDDEN'; end if;
 select * into s from public.slot_sessions where user_id=p_user_id and game_slug='aztec-gold' for update;
 if not found then raise exception 'SESSION_NOT_FOUND'; end if;
 select * into r from public.slot_rounds where user_id=p_user_id and request_id=p_request_id for update;
 if not found then raise exception 'ROUND_NOT_FOUND'; end if;
 if amount is null or amount is distinct from r.payout then raise exception 'AWARD_MISMATCH'; end if;
 if r.status='paid' then return jsonb_build_object('outcome',r.outcome); end if;
 select balance_points into v_balance from public.tcg_wallets where user_id=p_user_id for update;
 if v_balance is null then raise exception 'WALLET_NOT_FOUND'; end if;
 update public.tcg_wallets set balance_points=v_balance+amount,updated_at=now() where user_id=p_user_id;
 if amount>0 then
  insert into public.tcg_ledger(user_id,delta_points,balance_before,balance_after,kind,ref_type,ref_id,idempotency_key,note,actor_id)
  values(p_user_id,amount,v_balance,v_balance+amount,'aztec','slot_round',p_request_id::text,'aztec-gold:win:'||p_request_id,'Aztec Gold award',p_user_id);
 end if;
 v_state:=jsonb_set(r.outcome->'state','{balance}',to_jsonb(v_balance+amount));
 v_outcome:=jsonb_set(r.outcome,'{state}',v_state);
 update public.slot_sessions set balance=v_balance+amount,state=v_state,last_spin_at=now() where id=s.id;
 update public.slot_rounds set status='paid',outcome=v_outcome where user_id=p_user_id and request_id=p_request_id;
 return jsonb_build_object('outcome',v_outcome);
end $$;
revoke all on function public.place_bet(numeric,uuid,uuid,integer,jsonb,text) from public,anon,authenticated;
revoke all on function public.credit_win(numeric,uuid,uuid) from public,anon,authenticated;
grant execute on function public.place_bet(numeric,uuid,uuid,integer,jsonb,text) to service_role;
grant execute on function public.credit_win(numeric,uuid,uuid) to service_role;
