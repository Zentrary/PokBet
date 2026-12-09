-- Operator controls and atomic POINTS settlement. Defaults remain disabled.
-- Install AFTER 20261209_create_slot_sessions.sql. No balance resets/backfills.
create table public.tcg_aztec_gold_config (
 id boolean primary key default true check(id),
 revision integer not null default 1 check(revision>0),
 enabled boolean not null default false,
 settings jsonb not null
);
insert into public.tcg_aztec_gold_config(settings) values('{"minBet":1,"maxBet":1000,"betStep":1,"dailyLimit":300,"rules":{"mode":"lines","variant":"STANDARD","volatility":"high","hitFrequency":25,"enabled":[4,8,10,16,30,49,50,57,70],"force":null,"ante":false,"tuning":{"weights":[38,24,18,12,8,5,3,1,2,4,4],"paytable":{"10":[3,8,20],"J":[4,10,25],"Q":[5,12,30],"K":[6,15,40],"A":[8,20,60],"Snake":[12,40,120],"Jaguar":[20,80,300],"Eagle":[30,150,800],"Mask":[30,150,800],"Sun":[0,0,0],"Coin":[0,0,0]},"scale":{"STANDARD":0.317985,"BONUS_BUY":0.286597},"maxWin":25000,"cascadeDepth":6,"featureBuy":100,"bonusBuy":80,"superBuy":150,"antePercent":25,"doubleChancePercent":50,"freeSpins":10,"superSpins":8,"maxFreeSpins":50,"scatterPays":[2,5,20]}}}'::jsonb);
create table public.tcg_aztec_gold_config_audit (
 id bigint generated always as identity primary key,
 actor_id uuid not null references auth.users(id),
 before_config jsonb not null,after_config jsonb not null,
 created_at timestamptz not null default now()
);
alter table public.tcg_aztec_gold_config enable row level security;
alter table public.tcg_aztec_gold_config_audit enable row level security;
create policy aztec_gold_config_read on public.tcg_aztec_gold_config for select using(true);
create policy aztec_gold_audit_admin on public.tcg_aztec_gold_config_audit for select to authenticated using(public.tcg_is_admin());
revoke all on public.tcg_aztec_gold_config,public.tcg_aztec_gold_config_audit from public,anon,authenticated,service_role;
grant select on public.tcg_aztec_gold_config to anon,authenticated,service_role;
grant select on public.tcg_aztec_gold_config_audit to authenticated;

create function public.tcg_validate_aztec_gold_settings(s jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare r jsonb:=s->'rules';t jsonb:=s#>'{rules,tuning}'; k text; v numeric; a jsonb; sym text; n integer;
begin
 if jsonb_typeof(s) is distinct from 'object' or jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(t) is distinct from 'object' then return false;end if;
 foreach k in array array['minBet','maxBet','betStep','dailyLimit'] loop
  if jsonb_typeof(s->k) is distinct from 'number' then return false;end if;
  v:=(s->>k)::numeric;if v<>trunc(v) or v<1 or v>(case when k='dailyLimit' then 10000 else 1000 end) then return false;end if;
 end loop;
 if (s->>'maxBet')::int<(s->>'minBet')::int or ((s->>'maxBet')::int-(s->>'minBet')::int)%(s->>'betStep')::int<>0 then return false;end if;
 if (r->>'mode') is null or (r->>'mode') not in ('lines','cluster','megaways','anywhere','multiway','dual') or (r->>'variant') is null or (r->>'variant') not in ('STANDARD','BONUS_BUY') or (r->>'volatility') is null or (r->>'volatility') not in ('low','medium','high') or jsonb_typeof(r->'ante') is distinct from 'boolean' or r->'force' is distinct from 'null'::jsonb then return false;end if;
 if jsonb_typeof(r->'hitFrequency') is distinct from 'number' or (r->>'hitFrequency')::numeric not between 5 and 45 or (r->>'hitFrequency')::numeric<>trunc((r->>'hitFrequency')::numeric) then return false;end if;
 if jsonb_typeof(r->'enabled') is distinct from 'array' or jsonb_array_length(r->'enabled')>70 then return false;end if;
 for a in select * from jsonb_array_elements(r->'enabled') loop
  if jsonb_typeof(a) is distinct from 'number' then return false;end if;
  v:=a::numeric;if v<>trunc(v) or v not between 1 and 70 then return false;end if;
 end loop;
 if (select count(*)<>count(distinct value) from jsonb_array_elements(r->'enabled')) then return false;end if;
 foreach k in array array['weights','scatterPays'] loop
  if jsonb_typeof(t->k) is distinct from 'array' or jsonb_array_length(t->k)<>(case when k='weights' then 11 else 3 end) then return false;end if;
  for a in select * from jsonb_array_elements(t->k) loop
   if jsonb_typeof(a) is distinct from 'number' then return false;end if;
   v:=a::numeric;if v<(case when k='weights' then 1 else 0 end) or v>100 or (k='weights' and v<>trunc(v)) then return false;end if;
  end loop;
 end loop;
 foreach sym in array array['10','J','Q','K','A','Snake','Jaguar','Eagle','Mask','Sun','Coin'] loop
  a:=t#>array['paytable',sym];if jsonb_typeof(a) is distinct from 'array' or jsonb_array_length(a)<>3 then return false;end if;
  for n in 0..2 loop
   if jsonb_typeof(a->n) is distinct from 'number' then return false;end if;
   v:=(a->>n)::numeric;if v<0 or v>5000 or (sym in ('Sun','Coin') and v<>0) then return false;end if;
  end loop;
  if (a->>0)::numeric>(a->>1)::numeric or (a->>1)::numeric>(a->>2)::numeric then return false;end if;
 end loop;
 foreach k in array array['STANDARD','BONUS_BUY'] loop
  if jsonb_typeof(t#>array['scale',k]) is distinct from 'number' or (t#>>array['scale',k])::numeric not between 0.001 and 5 then return false;end if;
 end loop;
 foreach k in array array['maxWin','cascadeDepth','featureBuy','bonusBuy','superBuy','antePercent','doubleChancePercent','freeSpins','superSpins','maxFreeSpins'] loop
  if jsonb_typeof(t->k) is distinct from 'number' then return false;end if;
  v:=(t->>k)::numeric;
  if v<>trunc(v) or v<(case when k in ('antePercent','doubleChancePercent') then 0 else 1 end) or v>(case when k='maxWin' then 25000 when k='cascadeDepth' then 6 when k in ('featureBuy','bonusBuy','superBuy') then 200 when k in ('antePercent','doubleChancePercent') then 100 else 50 end) then return false;end if;
 end loop;
 return (t->>'maxFreeSpins')::int>=greatest((t->>'freeSpins')::int,(t->>'superSpins')::int);
exception when others then return false;
end $$;
alter table public.tcg_aztec_gold_config add constraint aztec_gold_settings_valid check(public.tcg_validate_aztec_gold_settings(settings));

create function public.tcg_admin_aztec_gold_config(p_revision integer,p_enabled boolean,p_settings jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare old_cfg public.tcg_aztec_gold_config;new_cfg public.tcg_aztec_gold_config;
begin
 if not public.tcg_is_admin() then raise exception 'FORBIDDEN';end if;
 if p_enabled is null or not public.tcg_validate_aztec_gold_settings(p_settings) then raise exception 'INVALID_CONFIG';end if;
 select * into strict old_cfg from public.tcg_aztec_gold_config where id for update;
 if p_revision is distinct from old_cfg.revision then raise exception 'CONFIG_CHANGED';end if;
 update public.tcg_aztec_gold_config set revision=revision+1,enabled=p_enabled,settings=p_settings where id returning * into new_cfg;
 -- Compatibility gate for the existing low-level wallet functions.
 insert into public.tcg_settings(key,value) values('aztec_gold_enabled',to_jsonb(case when p_enabled then '1' else '0' end)) on conflict(key) do update set value=excluded.value;
 insert into public.tcg_aztec_gold_config_audit(actor_id,before_config,after_config) values(auth.uid(),to_jsonb(old_cfg),to_jsonb(new_cfg));
 return to_jsonb(new_cfg);
end $$;
revoke all on function public.tcg_admin_aztec_gold_config(integer,boolean,jsonb) from public,anon;
grant execute on function public.tcg_admin_aztec_gold_config(integer,boolean,jsonb) to authenticated;

alter table public.slot_rounds add column config_revision integer;
alter table public.slot_rounds add column action text;
alter table public.slot_rounds add column base_bet integer;

-- Debit, award, session advance and durable response commit in ONE transaction.
-- Even zero-stake bonus actions acquire the same user/session lock and compare seq.
create function public.tcg_aztec_gold_settle(p_user_id uuid,p_request_id uuid,p_request_hash text,p_expected_seq integer,p_revision integer,p_action text,p_bet integer,p_outcome jsonb)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare cfg public.tcg_aztec_gold_config;s public.slot_sessions;r public.slot_rounds; active boolean;bet numeric;prize numeric;n integer;result jsonb;
begin
 if current_setting('role',true) is distinct from 'service_role' then raise exception 'FORBIDDEN';end if;
 if p_user_id is null or p_request_id is null or p_request_hash is null or p_request_hash!~'^[a-f0-9]{64}$' then raise exception 'INVALID_REQUEST';end if;
 perform pg_advisory_xact_lock(hashtextextended('aztec-gold:'||p_user_id::text,0));
 select * into r from public.slot_rounds where user_id=p_user_id and request_id=p_request_id;
 if found then
  if r.request_hash is distinct from p_request_hash then raise exception 'IDEMPOTENCY_CONFLICT';end if;
  -- Reconcile a legacy pending round even during maintenance. Never debit it again.
  return public.credit_win(r.payout,p_request_id,p_user_id);
 end if;
 select * into strict cfg from public.tcg_aztec_gold_config where id for share;
 if not cfg.enabled then raise exception 'GAME_DISABLED';end if;
 if p_action is null or p_action not in ('spin','feature-buy','bonus-buy','pick','respin','wheel','climb','cashout','gamble','mission') then raise exception 'INVALID_ACTION';end if;
 select * into s from public.slot_sessions where user_id=p_user_id and game_slug='aztec-gold' for update;
 active:=coalesce((s.state->>'freeSpins')::int,0)>0 or coalesce((s.state->>'respins')::int,0)>0 or coalesce(s.state->'bonus','null'::jsonb)<>'null'::jsonb;
 if not active and p_action in ('gamble','cashout','mission') then
  -- These actions depend on the previously stored rules and cap, not new rules.
  active:=coalesce(s.state->>'operatorRevision','')<>'';
 end if;
 if active then
  if (s.state->>'operatorRevision')::int is distinct from p_revision or s.state->'config' is distinct from p_outcome#>'{state,config}' then raise exception 'CONFIG_CHANGED';end if;
 else
  if cfg.revision is distinct from p_revision or cfg.settings->'rules' is distinct from p_outcome#>'{state,config}' then raise exception 'CONFIG_CHANGED';end if;
 end if;
 if p_bet is null or p_bet<1 or p_bet>1000 then raise exception 'INVALID_BET';end if;
 if not active and (p_bet<(cfg.settings->>'minBet')::int or p_bet>(cfg.settings->>'maxBet')::int or (p_bet-(cfg.settings->>'minBet')::int)%(cfg.settings->>'betStep')::int<>0) then raise exception 'INVALID_BET';end if;
 if (p_outcome#>>'{state,operatorRevision}')::int is distinct from p_revision then raise exception 'INVALID_REVISION';end if;
 bet:=(p_outcome->>'cost')::numeric;prize:=(p_outcome->>'payout')::numeric;
 if prize is null or prize<0 or prize<>trunc(prize) or prize+coalesce((s.state->>'roundWin')::numeric,0)<0 then raise exception 'INVALID_AWARD';end if;
 if bet>0 then
  select count(*) into n from public.slot_rounds where user_id=p_user_id and stake>0 and created_at>=date_trunc('day',now());
  if n>=(cfg.settings->>'dailyLimit')::int then raise exception 'DAILY_LIMIT_REACHED';end if;
 end if;
 perform public.place_bet(bet,p_request_id,p_user_id,p_expected_seq,p_outcome,p_request_hash);
 result:=public.credit_win(prize,p_request_id,p_user_id);
 update public.slot_rounds set config_revision=p_revision,action=p_action,base_bet=p_bet where user_id=p_user_id and request_id=p_request_id;
 return result;
end $$;
-- Keep low-level helpers private. Only the atomic wrapper is exposed to the server.
revoke all on function public.place_bet(numeric,uuid,uuid,integer,jsonb,text),public.credit_win(numeric,uuid,uuid) from service_role;
revoke all on function public.tcg_aztec_gold_settle(uuid,uuid,text,integer,integer,text,integer,jsonb) from public,anon,authenticated;
grant execute on function public.tcg_aztec_gold_settle(uuid,uuid,text,integer,integer,text,integer,jsonb) to service_role;
