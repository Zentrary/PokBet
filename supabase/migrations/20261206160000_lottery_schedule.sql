-- ============================================================================
-- Lottery — schedule by countdown interval (N draws per day), not fixed clock times
-- ============================================================================
-- Replaces the fixed "noon 12:00 / midnight 00:00" schedule with a configurable
-- "draws per day" interval. Admin sets `lottery_draws_per_day` (1–24, default 2).
-- Bangkok draw slots are evenly spaced through the day: slot 0 at 00:00, slot 1
-- at 24/N hours, slot 2 at 48/N hours, ... The draw key scheme changes from
-- 'YYYY-MM-DD-noon|midnight' to 'YYYY-MM-DD-d{i}' (d{0} = slot 0).
--
-- A later change to the interval applies to NEW draws only — draws already
-- recorded (open or drawn) keep their stored draws_at. Existing legacy rows
-- are migrated in place: the key/slot are rewritten from the stored
-- draws_at, draws_at itself is untouched, and all tickets are moved to the
-- migrated key in the same transaction.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

/** Number of draws per day (1–24, default 2). */
create or replace function public.tcg_lottery_draws_per_day()
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select least(24, greatest(1, coalesce(
    (select (s.value #>> '{}')::numeric from public.tcg_settings s
      where s.key = 'lottery_draws_per_day'
        and (s.value #>> '{}') ~ '^[0-9]+$'),
    2))::int);
$$;

-- ---------------------------------------------------------------------------
-- Schema: let the slot column carry 'd{i}' (and keep legacy values valid)
-- ---------------------------------------------------------------------------

alter table public.tcg_lottery_draws drop constraint if exists tcg_lottery_draws_slot_check;
alter table public.tcg_lottery_draws
  add constraint tcg_lottery_draws_slot_check
  check (slot ~ '^d[0-9]{1,2}$' or slot in ('noon', 'midnight'));

-- ---------------------------------------------------------------------------
-- Migrate legacy rows in place (key/slot → 'd{i}', derived from the stored
-- draws_at, so the exact legacy time is preserved regardless of the old
-- configured clock time)
-- ---------------------------------------------------------------------------

alter table public.tcg_lottery_tickets drop constraint if exists tcg_lottery_tickets_draw_key_fkey;

do $$
declare
  v_row record;
  v_bkk timestamp;
  v_hours numeric;
  v_n int;
  v_i int;
  v_key text;
  v_count int := 0;
begin
  select public.tcg_lottery_draws_per_day() into v_n;
  for v_row in
    select key, slot, draws_at from public.tcg_lottery_draws
    where key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-(noon|midnight)$'
  loop
    v_bkk := v_row.draws_at at time zone 'Asia/Bangkok';
    v_hours := extract(hour from v_bkk) + extract(minute from v_bkk) / 60.0 + extract(second from v_bkk) / 3600.0;
    v_i := round(v_hours / (24.0 / v_n))::int;
    v_i := least(greatest(v_i, 0), v_n - 1);
    v_key := v_bkk::date::text || '-d' || v_i::text;

    update public.tcg_lottery_tickets
      set draw_key = v_key, updated_at = now()
      where draw_key = v_row.key;

    update public.tcg_lottery_draws
      set key = v_key, slot = 'd' || v_i::text, updated_at = now()
      where key = v_row.key;

    v_count := v_count + 1;
  end loop;
  raise notice 'lottery_schedule: migrated % legacy draw(s)', v_count;
end $$;

alter table public.tcg_lottery_tickets
  add constraint tcg_lottery_tickets_draw_key_fkey
  foreign key (draw_key) references public.tcg_lottery_draws(key) on delete cascade;

-- ---------------------------------------------------------------------------
-- Draw time — slot i of day D = 00:00 Bangkok + i * (24/N) hours
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_draw_time(p_key text)
returns timestamptz language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_date text; v_slot text; v_i int; v_n int;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  v_date := substr(p_key, 1, 10);
  v_slot := substr(p_key, 12);
  v_i := substr(v_slot, 2)::int;

  v_n := public.tcg_lottery_draws_per_day();
  if v_i < 0 or v_i >= v_n then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  return (v_date::date at time zone 'Asia/Bangkok')
    + make_interval(secs => v_i * 86400.0 / v_n);
end $function$;

-- ---------------------------------------------------------------------------
-- Next key — the slot that is up next (today), else tomorrow's first slot
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_next_key(p_now timestamptz default now())
returns text language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_bkk timestamp; v_date date; v_n int; v_i int; v_t timestamptz;
begin
  v_bkk := p_now at time zone 'Asia/Bangkok';
  v_date := v_bkk::date;
  v_n := public.tcg_lottery_draws_per_day();

  for v_i in 0..v_n - 1 loop
    v_t := (v_date at time zone 'Asia/Bangkok') + make_interval(secs => v_i * 86400.0 / v_n);
    if v_t > p_now then
      return v_date::text || '-d' || v_i::text;
    end if;
  end loop;

  return (v_date + 1)::text || '-d0';
end $function$;

-- ---------------------------------------------------------------------------
-- Ensure draw — new key format, new key/slot text (draws_at pinned at insert)
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_ensure_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_slot text; v_draws_at timestamptz; v_row public.tcg_lottery_draws;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if found then
    return to_jsonb(v_row);
  end if;

  v_slot := substr(p_key, 12);
  v_draws_at := public.tcg_lottery_draw_time(p_key);
  insert into public.tcg_lottery_draws (key, draw_date, slot, draws_at, status)
    values (p_key, v_draws_at at time zone 'Asia/Bangkok'::date, v_slot, v_draws_at, 'open')
  on conflict (key) do nothing;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  return to_jsonb(v_row);
end $function$;

-- ---------------------------------------------------------------------------
-- Buy — validate the new key format
-- ---------------------------------------------------------------------------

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

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found then
    perform public.tcg_lottery_ensure_draw(p_key);
    select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  end if;

  if v_row.status = 'drawn' then
    raise exception 'LOTTERY_CLOSED' using errcode = '22023';
  end if;

  -- Purchase window closes `lottery_close_minutes` before the draw.
  if now() >= v_row.draws_at - (public.tcg_lottery_close_minutes() || ' minutes')::interval then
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
    where t.user_id = v_uid and t.draw_key = p_key and t.idempotency_key = p_idem
  ) into v_duplicate;
  if v_duplicate then
    select * into v_ticket from public.tcg_lottery_tickets t
      where t.user_id = v_uid and t.draw_key = p_key and t.idempotency_key = p_idem;
    return jsonb_build_object('ok', true, 'replayed', true, 'ticket', to_jsonb(v_ticket));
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

-- ---------------------------------------------------------------------------
-- Public config — returns draws_per_day instead of fixed times
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_public_config()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $function$
begin
  return jsonb_build_object(
    'enabled', lower(coalesce((select (value #>> '{}') from public.tcg_settings where key = 'lottery_enabled'), 'true'))
      in ('1', 'true', 'on'),
    'price', coalesce(
      (select least(100000, greatest(10, (s.value #>> '{}')::numeric))
       from public.tcg_settings s
       where s.key = 'lottery_price'
         and (s.value #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$'),
      80),
    'close_minutes', public.tcg_lottery_close_minutes(),
    'draws_per_day', public.tcg_lottery_draws_per_day(),
    'tiers', jsonb_build_array(
      public.tcg_lottery_tier_prize(1, 6000000),
      public.tcg_lottery_tier_prize(2, 200000),
      public.tcg_lottery_tier_prize(3, 80000),
      public.tcg_lottery_tier_prize(4, 40000),
      public.tcg_lottery_tier_prize(5, 20000),
      public.tcg_lottery_tier_prize(6, 2000),
      public.tcg_lottery_tier_prize(7, 2000)
    )
  );
end $function$;

revoke all on function public.tcg_lottery_draw_time(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_wins(text[], text[]) from public, anon, authenticated;
revoke all on function public.tcg_lottery_ensure_draw(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_trigger_draw(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_buy(text, text[], text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_claim(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_draws_per_day() from public, anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;
grant execute on function public.tcg_lottery_draws_per_day() to anon, authenticated;
grant execute on function public.tcg_lottery_public_config() to anon, authenticated;
grant execute on function public.tcg_lottery_ensure_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_trigger_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_buy(text, text[], text) to authenticated;
grant execute on function public.tcg_lottery_claim(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Settings seed — draws_per_day defaults to 2 (preserves the current schedule);
-- an admin-chosen value is kept. Legacy noon/midnight time rows are left in
-- place (ignored by the new schedule) so no config context is lost.
-- ---------------------------------------------------------------------------

insert into public.tcg_settings (key, value) values
  ('lottery_draws_per_day', '2'::jsonb)
on conflict (key) do nothing;
