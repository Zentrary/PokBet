-- ============================================================================
-- Lottery admin config — draw times, close window, tier prizes
-- ============================================================================
-- Until this lands, every draw happened at 12:00 and 00:00 Asia/Bangkok with a
-- 30-minute close window and 7 hard-coded prize tiers. After it lands, the same RPCs read these
-- tcg_settings rows instead, so the admin page can set all of them without
-- touching the RPCs:
--
--   lottery_draw_time_noon      "HH:MM" (Asia/Bangkok)  — default 12:00
--   lottery_draw_time_midnight  "HH:MM" (Asia/Bangkok)  — default 00:00
--   lottery_close_minutes       int 1–120               — default 30
--   lottery_tier_1 .. lottery_tier_7  int 0–12000000     — default below
--
-- IMPORTANT: settings only affect draws created AFTER this migration (and
-- existing draws keep their stored draws_at). Draws already recorded with the
-- old times are left as-is — their Bangkok wall-clock time and numbers are
-- untouched.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

/** Read a validated HH:MM (Asia/Bangkok) setting, falling back to the default. */
create or replace function public.tcg_lottery_time_str(p_key text, p_default text)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select s.value #>> '{}' from public.tcg_settings s
      where s.key = p_key
        and (s.value #>> '{}') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
    p_default);
$$;

/** Minutes before the draw at which purchases close (1–120, default 30). */
create or replace function public.tcg_lottery_close_minutes()
returns int language sql stable security definer set search_path = public, pg_temp as $$
  select least(120, greatest(1, coalesce(
    (select (s.value #>> '{}')::numeric from public.tcg_settings s
      where s.key = 'lottery_close_minutes'
        and (s.value #>> '{}') ~ '^[0-9]+$'),
    30))::int);
$$;

/** Prize for a tier (1–7), 0–12,000,000 points (defaults are the Thai-style structure). */
create or replace function public.tcg_lottery_tier_prize(p_tier int, p_default numeric)
returns numeric language sql stable security definer set search_path = public, pg_temp as $$
  select least(12000000, greatest(0, coalesce(
    (select (s.value #>> '{}')::numeric from public.tcg_settings s
      where s.key = 'lottery_tier_' || p_tier::text
        and (s.value #>> '{}') ~ '^[0-9]+(\.[0-9]+)?$'),
    p_default)));
$$;

-- ---------------------------------------------------------------------------
-- Draw time — now reads the configured slot time (12:00 / 00:00, Bangkok)
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_draw_time(p_key text)
returns timestamptz language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_date text; v_slot text; v_time text;
begin
  v_date := substr(p_key, 1, 10);
  v_slot := substr(p_key, 12);
  if v_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or v_slot not in ('noon', 'midnight')
     or substr(p_key, 11, 1) <> '-'
  then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  v_time := public.tcg_lottery_time_str(
    case when v_slot = 'noon' then 'lottery_draw_time_noon' else 'lottery_draw_time_midnight' end,
    case when v_slot = 'noon' then '12:00' else '00:00' end);

  return (v_date::date + v_time::time) at time zone 'Asia/Bangkok';
end $function$;

-- ---------------------------------------------------------------------------
-- Next key — the draw that is up next for the given moment
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_next_key(p_now timestamptz default now())
returns text language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_bkk timestamp; v_date date; v_noon time; v_mid time;
  v_next_noon timestamptz; v_next_mid timestamptz;
begin
  v_bkk := p_now at time zone 'Asia/Bangkok';
  v_date := v_bkk::date;
  v_noon := public.tcg_lottery_time_str('lottery_draw_time_noon', '12:00')::time;
  v_mid  := public.tcg_lottery_time_str('lottery_draw_time_midnight', '00:00')::time;

  -- Today's draws; if they have passed, tomorrow's same-slot draw stands in.
  v_next_noon := (v_date + v_noon) at time zone 'Asia/Bangkok';
  v_next_mid  := (v_date + v_mid)  at time zone 'Asia/Bangkok';

  if now() >= v_next_noon then
    v_next_noon := (v_date + 1 + v_noon) at time zone 'Asia/Bangkok';
  end if;
  if now() >= v_next_mid then
    v_next_mid := (v_date + 1 + v_mid) at time zone 'Asia/Bangkok';
  end if;

  if v_next_noon <= v_next_mid then
    return (v_next_noon at time zone 'Asia/Bangkok')::date::text || '-noon';
  else
    return (v_next_mid at time zone 'Asia/Bangkok')::date::text || '-midnight';
  end if;
end $function$;

-- ---------------------------------------------------------------------------
-- Prize table — tier prizes come from settings now (defaults = old table)
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_wins(p_draw text[], p_ticket text[])
returns jsonb language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_n int; v_f3 int; v_l3 int; v_f2 int; v_l2 int;
  v_t1 numeric; v_t2 numeric; v_t3 numeric; v_t4 numeric; v_t5 numeric; v_t6 numeric; v_t7 numeric;
begin
  if p_draw is null or p_ticket is null
     or cardinality(p_draw) <> 6 or cardinality(p_ticket) <> 6
  then
    return jsonb_build_object('payout', 0, 'tier', null);
  end if;

  -- Tier prizes are read from tcg_settings at call time; ticket wins are snapshotted
  -- onto the ticket at settle time, so already-settled tickets are never re-priced.
  v_t1 := public.tcg_lottery_tier_prize(1, 6000000);
  v_t2 := public.tcg_lottery_tier_prize(2, 200000);
  v_t3 := public.tcg_lottery_tier_prize(3, 80000);
  v_t4 := public.tcg_lottery_tier_prize(4, 40000);
  v_t5 := public.tcg_lottery_tier_prize(5, 20000);
  v_t6 := public.tcg_lottery_tier_prize(6, 2000);
  v_t7 := public.tcg_lottery_tier_prize(7, 2000);

  select count(*) into v_n from generate_series(1, 6) i where p_ticket[i] = p_draw[i];
  if v_n = 6 then
    return jsonb_build_object('payout', v_t1, 'tier', '1', 'matched', 6);
  end if;
  if v_n = 5 then
    return jsonb_build_object('payout', v_t2, 'tier', '2', 'matched', 5);
  end if;
  if v_n = 4 then
    return jsonb_build_object('payout', v_t3, 'tier', '3', 'matched', 4);
  end if;

  select count(*) into v_f3 from generate_series(1, 3) i where p_ticket[i] = p_draw[i];
  if v_f3 = 3 then
    return jsonb_build_object('payout', v_t4, 'tier', '4', 'matched', 3);
  end if;
  select count(*) into v_l3 from generate_series(4, 6) i where p_ticket[i] = p_draw[i];
  if v_l3 = 3 then
    return jsonb_build_object('payout', v_t5, 'tier', '5', 'matched', 3);
  end if;

  select count(*) into v_f2 from generate_series(1, 2) i where p_ticket[i] = p_draw[i];
  if v_f2 = 2 then
    return jsonb_build_object('payout', v_t6, 'tier', '6', 'matched', 2);
  end if;
  select count(*) into v_l2 from generate_series(5, 6) i where p_ticket[i] = p_draw[i];
  if v_l2 = 2 then
    return jsonb_build_object('payout', v_t7, 'tier', '7', 'matched', 2);
  end if;

  return jsonb_build_object('payout', 0, 'tier', null);
end $function$;

-- ---------------------------------------------------------------------------
-- Buy — close window comes from the close_minutes setting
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
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-(noon|midnight)$' then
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
-- Public config — now returns the whole game, not just enabled/price
-- ---------------------------------------------------------------------------

create or replace function public.tcg_lottery_public_config()
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $function$
begin
  -- settings rows stay hidden from raw selects (RLS); this is the one public read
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
    'noon_time', public.tcg_lottery_time_str('lottery_draw_time_noon', '12:00'),
    'midnight_time', public.tcg_lottery_time_str('lottery_draw_time_midnight', '00:00'),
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
revoke all on function public.tcg_lottery_time_str(text, text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_close_minutes() from public, anon, authenticated;
revoke all on function public.tcg_lottery_tier_prize(int, numeric) from public, anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;
grant execute on function public.tcg_lottery_public_config() to anon, authenticated;
grant execute on function public.tcg_lottery_ensure_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_trigger_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_buy(text, text[], text) to authenticated;
grant execute on function public.tcg_lottery_claim(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Settings seed (idempotent)
-- ---------------------------------------------------------------------------

-- lottery_enabled is seeded once and never overwritten (an admin-chosen
-- on/off state is preserved). Everything this migration introduces is upserted
-- so a fresh install gets the Thai-style structure (80 pts, tier 1 = 6,000,000)
-- without touching any other settings row.
insert into public.tcg_settings (key, value) values
  ('lottery_enabled', 'true'::jsonb)
on conflict (key) do nothing;

insert into public.tcg_settings (key, value) values
  ('lottery_price', to_jsonb(80)),
  ('lottery_draw_time_noon', to_jsonb('12:00'::text)),
  ('lottery_draw_time_midnight', to_jsonb('00:00'::text)),
  ('lottery_close_minutes', to_jsonb(30)),
  ('lottery_tier_1', to_jsonb(6000000)),
  ('lottery_tier_2', to_jsonb(200000)),
  ('lottery_tier_3', to_jsonb(80000)),
  ('lottery_tier_4', to_jsonb(40000)),
  ('lottery_tier_5', to_jsonb(20000)),
  ('lottery_tier_6', to_jsonb(2000)),
  ('lottery_tier_7', to_jsonb(2000))
on conflict (key) do update set value = excluded.value;
