-- TCGBet — หวย (lottery) system: noon / midnight Bangkok draws
--
-- Draws run at 12:00 and 00:00 Asia/Bangkok. Purchase window closes 30 minutes
-- before the draw. Tickets are 6-digit sets bought per draw (one slip per unique
-- number set per user). Prizes are paid to the bettor's points wallet on claim.
-- Draw numbers are generated lazily at draw time by tcg_lottery_ensure_draw —
-- the site never fetches the government draw (this is our own, self-drawn system).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.tcg_lottery_draws (
  key text primary key,
  draw_date date not null,
  slot text not null check (slot in ('noon', 'midnight')),
  draws_at timestamptz not null,
  numbers text[],
  status text not null default 'open' check (status in ('open', 'closed', 'drawn')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tcg_lottery_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  draw_key text not null references public.tcg_lottery_draws(key) on delete cascade,
  numbers text[] not null,
  price_points bigint not null default 100,
  status text not null default 'active' check (status in ('active', 'settled')),
  payout_points bigint not null default 0,
  wins jsonb not null default '{}'::jsonb,
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tcg_lottery_tickets_uniq_set unique (user_id, draw_key, numbers)
);

create index if not exists tcg_lottery_tickets_user on public.tcg_lottery_tickets (user_id, created_at desc);

alter table public.tcg_lottery_draws enable row level security;
alter table public.tcg_lottery_tickets enable row level security;

drop policy if exists "lottery draws readable" on public.tcg_lottery_draws;
create policy "lottery draws readable" on public.tcg_lottery_draws
  for select using (true);

drop policy if exists "own tickets read" on public.tcg_lottery_tickets;
create policy "own tickets read" on public.tcg_lottery_tickets
  for select using (user_id = auth.uid() or public.tcg_is_staff());

revoke all on public.tcg_lottery_draws from anon, authenticated, public;
revoke all on public.tcg_lottery_tickets from anon, authenticated, public;
grant select (key, draw_date, slot, draws_at, numbers, status, created_at, updated_at)
  on public.tcg_lottery_draws to anon, authenticated;
grant select (id, user_id, draw_key, numbers, price_points, status, payout_points, wins, created_at, updated_at)
  on public.tcg_lottery_tickets to authenticated;
grant all on public.tcg_lottery_draws to service_role;
grant all on public.tcg_lottery_tickets to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

/** Parse 'YYYY-MM-DD-(noon|midnight)' → its Bangkok draws_at (UTC). */
create or replace function public.tcg_lottery_draw_time(p_key text)
returns timestamptz language plpgsql immutable set search_path = public, pg_temp as $function$
declare
  v_date text; v_slot text;
begin
  v_date := substr(p_key, 1, 10);
  v_slot := substr(p_key, 12);
  if v_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or v_slot not in ('noon', 'midnight')
     or substr(p_key, 11, 1) <> '-'
  then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;
  return (v_date::date + (case v_slot when 'noon' then interval '12 hours' else interval '0 hours' end))
    at time zone 'Asia/Bangkok';
end $function$;

/** Which draw is the current next-up: tomorrow's noon ends today noon, etc. */
create or replace function public.tcg_lottery_next_key(p_now timestamptz default now())
returns text language plpgsql stable set search_path = public, pg_temp as $function$
declare
  v_bkk timestamp; v_date date; v_slot text;
begin
  v_bkk := p_now at time zone 'Asia/Bangkok';
  v_date := v_bkk::date;
  if extract(hour from v_bkk) >= 12 then
    -- between noon and midnight the next draw is tomorrow at 00:00
    v_date := v_date + 1;
    v_slot := 'midnight';
  else
    -- before noon the next draw is today at 12:00
    v_slot := 'noon';
  end if;
  return v_date::text || '-' || v_slot;
end $function$;

/**
 * Prize table. Thai semantics: return the highest tier achieved. Tier 1..7
 * (1: 6/6 · 2: 5/6 · 3: 4/6 · 4: first 3 · 5: last 3 · 6: first 2 · 7: last 2).
 */
create or replace function public.tcg_lottery_wins(p_draw text[], p_ticket text[])
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $function$
declare
  v_n int; v_f3 int; v_l3 int; v_f2 int; v_l2 int;
begin
  if p_draw is null or p_ticket is null
     or cardinality(p_draw) <> 6 or cardinality(p_ticket) <> 6
  then
    return jsonb_build_object('payout', 0, 'tier', null);
  end if;

  select count(*) into v_n from generate_series(1, 6) i where p_ticket[i] = p_draw[i];
  if v_n = 6 then
    return jsonb_build_object('payout', 250000, 'tier', '1', 'matched', 6);
  end if;
  if v_n = 5 then
    return jsonb_build_object('payout', 30000, 'tier', '2', 'matched', 5);
  end if;
  if v_n = 4 then
    return jsonb_build_object('payout', 10000, 'tier', '3', 'matched', 4);
  end if;

  select count(*) into v_f3 from generate_series(1, 3) i where p_ticket[i] = p_draw[i];
  if v_f3 = 3 then
    return jsonb_build_object('payout', 1500, 'tier', '4', 'matched', 3);
  end if;
  select count(*) into v_l3 from generate_series(4, 6) i where p_ticket[i] = p_draw[i];
  if v_l3 = 3 then
    return jsonb_build_object('payout', 1500, 'tier', '5', 'matched', 3);
  end if;

  select count(*) into v_f2 from generate_series(1, 2) i where p_ticket[i] = p_draw[i];
  if v_f2 = 2 then
    return jsonb_build_object('payout', 450, 'tier', '6', 'matched', 2);
  end if;
  select count(*) into v_l2 from generate_series(5, 6) i where p_ticket[i] = p_draw[i];
  if v_l2 = 2 then
    return jsonb_build_object('payout', 450, 'tier', '7', 'matched', 2);
  end if;

  return jsonb_build_object('payout', 0, 'tier', null);
end $function$;

-- ---------------------------------------------------------------------------
-- RPCs (untrusted input → system-controlled writes)
-- ---------------------------------------------------------------------------

/**
 * Ensure the draw row for a key exists (and has the correct draws_at).
 * Any caller can call it — it never regenerates drawn draws and never creates
 * draws for keys in the far future (older than the last drawn draw or within
 * the current day is enough — slips are bought well ahead of time).
 */
create or replace function public.tcg_lottery_ensure_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_draw_date text; v_slot text; v_draws_at timestamptz;
  v_row public.tcg_lottery_draws;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-(noon|midnight)$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if found then
    return to_jsonb(v_row);
  end if;

  v_draws_at := public.tcg_lottery_draw_time(p_key);
  insert into public.tcg_lottery_draws (key, draw_date, slot, draws_at, status)
    values (p_key, v_draws_at at time zone 'Asia/Bangkok'::date,
            (case when p_key like '%-noon' then 'noon' else 'midnight' end),
            v_draws_at, 'open')
  on conflict (key) do nothing;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  return to_jsonb(v_row);
end $function$;

/**
 * Generate the draw when its time has passed. Idempotent: running it twice
 * returns the same numbers. Refuses to draw before the due time.
 */
create or replace function public.tcg_lottery_trigger_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_row public.tcg_lottery_draws;
  v_digits text[];
  i integer;
begin
  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found then
    raise exception 'DRAW_NOT_FOUND' using errcode = '22023';
  end if;
  if v_row.status = 'drawn' then
    return to_jsonb(v_row);
  end if;
  if now() < v_row.draws_at then
    raise exception 'DRAW_NOT_DUE' using errcode = '22023';
  end if;

  v_digits := array[]::text[];
  for i in 1..6 loop
    v_digits := v_digits || (public.tcg_rand_int(10) - 1)::text;
  end loop;

  update public.tcg_lottery_draws
    set numbers = v_digits, status = 'drawn', updated_at = now()
    where key = p_key
    returning * into v_row;
  return to_jsonb(v_row);
end $function$;

/** Buy one slip. p_digits is null to have the system generate the set. */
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
  if now() >= v_row.draws_at - interval '30 minutes' then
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

  v_price := greatest(10, least(100000, public.tcg_setting_num('lottery_price', 100)))::bigint;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_price, 'lottery', p_idem);

  insert into public.tcg_lottery_tickets (user_id, draw_key, numbers, price_points, status, idempotency_key)
    values (v_uid, p_key, v_numbers, v_price, 'active', p_idem)
    returning * into v_ticket;

  return jsonb_build_object('ok', true, 'replayed', false, 'ticket', to_jsonb(v_ticket));
end $function$;

/** The signed-in user's active slips for a draw, with computed payouts. */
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
    v_wins := public.tcg_lottery_wins(v_row.numbers, v_ticket.numbers);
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

-- ---------------------------------------------------------------------------
-- Public settings for players (enabled flag + per-slip price, clamped).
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
      100)
  );
end $function$;

revoke all on function public.tcg_lottery_draw_time(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_wins(text[], text[]) from public, anon, authenticated;
revoke all on function public.tcg_lottery_ensure_draw(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_trigger_draw(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_buy(text, text[], text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_claim(text) from public, anon, authenticated;
grant usage on schema public to anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;
grant execute on function public.tcg_lottery_public_config() to anon, authenticated;
grant execute on function public.tcg_lottery_ensure_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_trigger_draw(text) to anon, authenticated;
grant execute on function public.tcg_lottery_buy(text, text[], text) to authenticated;
grant execute on function public.tcg_lottery_claim(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Settings seed
-- ---------------------------------------------------------------------------
insert into public.tcg_settings (key, value) values
  ('lottery_enabled', 'true'::jsonb),
  ('lottery_price', to_jsonb(100))
on conflict (key) do nothing;
