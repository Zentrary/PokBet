-- Freeze the advertised prize table when each draw is first created.
-- Older open draws receive the current table once; earlier advertised values cannot
-- be reconstructed from history. Already-settled tickets are never changed.
alter table public.tcg_lottery_draws add column if not exists prize_tiers jsonb;
update public.tcg_lottery_draws set prize_tiers = public.tcg_lottery_public_config()->'tiers'
  where prize_tiers is null and status <> 'drawn';

grant select (prize_tiers) on public.tcg_lottery_draws to anon, authenticated;

create or replace function public.tcg_lottery_capture_prizes()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.prize_tiers is null then
    new.prize_tiers := public.tcg_lottery_public_config()->'tiers';
  end if;
  return new;
end $$;
revoke all on function public.tcg_lottery_capture_prizes() from public, anon, authenticated;
drop trigger if exists lottery_capture_prizes on public.tcg_lottery_draws;
create trigger lottery_capture_prizes before insert on public.tcg_lottery_draws
for each row execute function public.tcg_lottery_capture_prizes();

create or replace function public.tcg_lottery_wins_at_prizes(p_draw text[], p_ticket text[], p_tiers jsonb)
returns jsonb language plpgsql stable set search_path = public, pg_temp as $$
declare v_result jsonb; v_tier integer;
begin
  v_result := public.tcg_lottery_wins(p_draw, p_ticket);
  if p_tiers is null or jsonb_typeof(p_tiers) <> 'array' or jsonb_array_length(p_tiers) <> 7 then
    return v_result; -- legacy drawn rounds retain the former claim behaviour
  end if;
  v_tier := nullif(v_result->>'tier', '')::integer;
  if v_tier is not null then
    v_result := jsonb_set(v_result, '{payout}', p_tiers -> (v_tier - 1));
  end if;
  return v_result;
end $$;
revoke all on function public.tcg_lottery_wins_at_prizes(text[], text[], jsonb) from public, anon, authenticated;

create or replace function public.tcg_lottery_settle_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_row public.tcg_lottery_draws;
  v_ticket record;
  v_wins jsonb;
  v_settled integer := 0;
  v_winners integer := 0;
  v_paid bigint := 0;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found or v_row.status <> 'drawn' or v_row.numbers is null then
    return jsonb_build_object('ok', false, 'reason', 'not_drawn', 'draw_key', p_key);
  end if;

  for v_ticket in
    select * from public.tcg_lottery_tickets t
    where t.draw_key = p_key and t.status = 'active'
    order by t.created_at
    for update
  loop
    v_wins := public.tcg_lottery_wins_at_prizes(v_row.numbers, v_ticket.numbers, v_row.prize_tiers);
    if coalesce((v_wins->>'payout')::bigint, 0) > 0 then
      perform public.tcg_payout_points(v_ticket.user_id, (v_wins->>'payout')::bigint, 'lottery',
        'lottery-win:' || v_ticket.id, 'รางวัลหวย ' || coalesce(v_wins->>'tier', '?'));
      v_winners := v_winners + 1;
      v_paid := v_paid + (v_wins->>'payout')::bigint;
    end if;
    update public.tcg_lottery_tickets
      set status = 'settled',
          payout_points = coalesce((v_wins->>'payout')::bigint, 0),
          wins = v_wins,
          updated_at = now()
      where id = v_ticket.id;
    v_settled := v_settled + 1;
  end loop;

  return jsonb_build_object('ok', true, 'draw_key', p_key,
    'settled', v_settled, 'winners', v_winners, 'paid', v_paid);
end $function$;

revoke all on function public.tcg_lottery_settle_draw(text) from public, anon, authenticated;
grant execute on function public.tcg_lottery_settle_draw(text) to service_role;


create or replace function public.tcg_lottery_claim(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid();
  v_row public.tcg_lottery_draws;
  v_tickets public.tcg_lottery_tickets[];
  v_total bigint := 0;
  v_claimed integer := 0;
  v_ticket record;
  v_wins jsonb;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found then raise exception 'DRAW_NOT_FOUND' using errcode = '22023'; end if;
  if v_row.status <> 'drawn' or v_row.numbers is null then
    return jsonb_build_object('ok', true, 'claimed', 0, 'total_payout', 0, 'tickets', '[]'::jsonb);
  end if;

  for v_ticket in
    select * from public.tcg_lottery_tickets t
    where t.user_id = v_uid and t.draw_key = p_key and t.status = 'active'
    order by t.created_at
    for update
  loop
    v_wins := public.tcg_lottery_wins_at_prizes(v_row.numbers, v_ticket.numbers, v_row.prize_tiers);
    if (v_wins->>'payout')::bigint > 0 then
      perform public.tcg_payout_points(v_uid, (v_wins->>'payout')::bigint, 'lottery',
        'lottery-win:' || v_ticket.id, 'รางวัลหวย ' || v_wins->>'tier');
      v_total := v_total + (v_wins->>'payout')::bigint;
    end if;
    update public.tcg_lottery_tickets
      set status = 'settled', payout_points = (v_wins->>'payout')::bigint,
          wins = v_wins, updated_at = now()
      where id = v_ticket.id;
    v_claimed := v_claimed + 1;
  end loop;

  return jsonb_build_object('ok', true, 'claimed', v_claimed,
    'total_payout', v_total,
    'tickets', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'draw_key', t.draw_key, 'numbers', t.numbers,
        'payout_points', t.payout_points, 'wins', t.wins)), '[]'::jsonb)
      from public.tcg_lottery_tickets t
      where t.user_id = v_uid and t.draw_key = p_key));
end $function$;


-- Serialize buys against drawing and replay even after sales close.
create or replace function public.tcg_lottery_buy(p_key text, p_digits text[], p_idem text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := public.tcg_game_guard('lottery', 'lottery_enabled');
  v_row public.tcg_lottery_draws;
  v_numbers text[];
  v_price bigint;
  v_ticket public.tcg_lottery_tickets;
  v_duplicate boolean;
  i integer;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;
  if coalesce(p_idem, '') is null or char_length(coalesce(p_idem, '')) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key for update;
  if not found then
    perform public.tcg_lottery_ensure_draw(p_key);
    select * into v_row from public.tcg_lottery_draws d where d.key = p_key for update;
  end if;

  select exists (
    select 1 from public.tcg_lottery_tickets t
    where t.user_id = v_uid and t.draw_key = p_key and t.idempotency_key = p_idem
  ) into v_duplicate;
  if v_duplicate then
    select * into v_ticket from public.tcg_lottery_tickets t
      where t.user_id = v_uid and t.draw_key = p_key and t.idempotency_key = p_idem;
    return jsonb_build_object('ok', true, 'replayed', true, 'ticket', to_jsonb(v_ticket));
  end if;


  if v_row.status = 'drawn' then
    raise exception 'LOTTERY_CLOSED' using errcode = '22023';
  end if;

  -- Purchase window closes `lottery_close_minutes` before the draw.
  if clock_timestamp() >= v_row.draws_at - (public.tcg_lottery_close_minutes() || ' minutes')::interval then
    raise exception 'LOTTERY_WINDOW_CLOSED' using errcode = '22023';
  end if;

  -- System pick: six digits, repeats allowed (Thai lotteries allow repeats).
  if p_digits is null then
    v_numbers := array[]::text[];
    for i in 1..6 loop
      v_numbers := v_numbers || (public.tcg_rand_int(10) - 1)::text;
    end loop;
  else
    if cardinality(p_digits) <> 6 then
      raise exception 'INVALID_DIGITS' using errcode = '22023';
    end if;
    v_numbers := p_digits;
    for i in 1..6 loop
      if v_numbers[i] is null or v_numbers[i] !~ '^[0-9]$' then
        raise exception 'INVALID_DIGITS' using errcode = '22023';
      end if;
    end loop;
  end if;


  select exists (
    select 1 from public.tcg_lottery_tickets t
    where t.user_id = v_uid and t.draw_key = p_key and t.numbers = v_numbers
  ) into v_duplicate;
  if v_duplicate then
    select * into v_ticket from public.tcg_lottery_tickets t
      where t.user_id = v_uid and t.draw_key = p_key and t.numbers = v_numbers;
    return jsonb_build_object('ok', true, 'replayed', true, 'ticket', to_jsonb(v_ticket));
  end if;

  v_price := greatest(10, least(100000, public.tcg_setting_num('lottery_price', 80)))::bigint;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_price, 'lottery', p_idem);

  insert into public.tcg_lottery_tickets (user_id, draw_key, numbers, price_points, status, idempotency_key)
    values (v_uid, p_key, v_numbers, v_price, 'active', p_idem)
    returning * into v_ticket;

  return jsonb_build_object('ok', true, 'replayed', false, 'ticket', to_jsonb(v_ticket));
end $function$;

-- Keep the current result in history instead of blocking the next draw for 30 minutes.
create or replace function public.tcg_lottery_next_key(p_now timestamptz default now())
returns text language plpgsql stable set search_path = public, pg_temp as $$
declare v_date date := (p_now at time zone 'Asia/Bangkok')::date;
  v_n integer := public.tcg_lottery_draws_per_day(); v_i integer; v_t timestamptz;
begin
  for v_i in 0..v_n-1 loop
    v_t := (v_date::timestamp at time zone 'Asia/Bangkok') + make_interval(secs => v_i * 86400.0 / v_n);
    if v_t > p_now then return v_date::text || '-d' || v_i::text; end if;
  end loop;
  return (v_date + 1)::text || '-d0';
end $$;

-- Lock draw creation against schedule changes.
create or replace function public.tcg_lottery_ensure_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.tcg_lottery_draws;
  v_draws_at timestamptz;
begin
  perform pg_advisory_xact_lock(hashtext('lottery-schedule-v1'));
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;
  select * into v_row from public.tcg_lottery_draws where key = p_key;
  if found then return to_jsonb(v_row); end if;
  -- Bound anonymous creation to the current Bangkok date and its neighbors.
  if substr(p_key, 1, 10)::date not between (now() at time zone 'Asia/Bangkok')::date - 1
      and (now() at time zone 'Asia/Bangkok')::date + 1 then
    raise exception 'DRAW_OUT_OF_RANGE' using errcode = '22023';
  end if;
  v_draws_at := public.tcg_lottery_draw_time(p_key);
  insert into public.tcg_lottery_draws (key, draw_date, slot, draws_at, status)
    values (p_key, (v_draws_at at time zone 'Asia/Bangkok')::date, substr(p_key, 12), v_draws_at, 'open')
    on conflict (key) do nothing;
  select * into v_row from public.tcg_lottery_draws where key = p_key;
  return to_jsonb(v_row);
end $$;

-- A day-based key cannot safely represent two schedules on the same date.
-- Refuse changes while today's or future draws exist, rather than silently
-- shifting, colliding with, or orphaning an existing draw.
create or replace function public.tcg_lottery_validate_schedule_setting()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare v_n integer; v_close integer; v_raw text; v_old jsonb;
begin
  if new.key not in ('lottery_draws_per_day', 'lottery_close_minutes') then return new; end if;
  perform pg_advisory_xact_lock(hashtext('lottery-schedule-v1'));
  select value into v_old from public.tcg_settings where key = new.key;
  if v_old is not distinct from new.value then return new; end if;
  v_raw := new.value #>> '{}';
  if v_raw is null or v_raw !~ '^[0-9]+$' or length(v_raw) > 3 then
    raise exception 'LOTTERY_INVALID_SCHEDULE' using errcode = '22023';
  end if;
  v_n := case when new.key = 'lottery_draws_per_day' then v_raw::integer else public.tcg_lottery_draws_per_day() end;
  v_close := case when new.key = 'lottery_close_minutes' then v_raw::integer else public.tcg_lottery_close_minutes() end;
  if v_n < 1 or v_n > 24 or v_close < 1 or v_close > 120 or v_close * v_n >= 1440 then
    raise exception 'LOTTERY_INVALID_SCHEDULE' using errcode = '22023';
  end if;
  if new.key = 'lottery_draws_per_day' and exists (
    select 1 from public.tcg_lottery_draws where draw_date >= (now() at time zone 'Asia/Bangkok')::date
  ) then
    raise exception 'LOTTERY_SCHEDULE_LOCKED: existing draws for today or later; schedule change requires an operator migration' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.tcg_lottery_validate_schedule_setting() from public, anon, authenticated;
drop trigger if exists lottery_schedule_guard on public.tcg_settings;
create trigger lottery_schedule_guard before insert or update on public.tcg_settings
for each row execute function public.tcg_lottery_validate_schedule_setting();
