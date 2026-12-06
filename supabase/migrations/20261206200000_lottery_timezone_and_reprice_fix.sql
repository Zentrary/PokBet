-- ============================================================================
-- 2026-12-06 · Live repair: lottery draw times were 12h off + every
--              ensure_draw call raised 22007, and tcg_reprice_cards was missing.
-- ============================================================================
-- Two production bugs, both reproduced against the live database before the fix:
--
-- 1. `tcg_lottery_draw_time` built the draw instant with
--        (v_date::date at time zone 'Asia/Bangkok') + make_interval(secs => …)
--    `date AT TIME ZONE zone` is already a *timestamp* (in that zone) — adding
--    `secs` to it returns a timestamp, and the implicit cast back to timestamptz
--    is interpreted in the session zone (UTC). Result: slot 0 of 2026-12-07 came
--    back as `2026-12-07 07:00+00` (14:00 Bangkok) instead of `07:00 Bangkok`.
--    Correct form: `(v_date::timestamp at time zone 'Asia/Bangkok')`, which is a
--    timestamptz (2026-12-06 17:00+00 = 07 Dec 00:00 Bangkok). Same fix in
--    `tcg_lottery_next_key`, which used the same expression.
--
-- 2. `tcg_lottery_ensure_draw` inserted
--        v_draws_at at time zone 'Asia/Bangkok'::date
--    `::` binds tighter than `AT TIME ZONE`, so PostgreSQL parsed this as
--    `v_draws_at at time zone ('Asia/Bangkok'::date)` → it tried to cast the
--    string 'Asia/Bangkok' to date and raised 22007 "invalid input syntax for
--    type date" on *every* call. PostgREST surfaced that as HTTP 400, which is
--    exactly the console flood the operator saw on tcg_lottery_ensure_draw and
--    tcg_lottery_trigger_draw. Correct form:
--        (v_draws_at at time zone 'Asia/Bangkok')::date
--
-- 3. `tcg_reprice_cards(p_seed integer)` (economy_rebalance, 2026-11-30) never
--    reached this project, so the admin button failed with
--    "Could not find the function public.tcg_reprice_cards(p_seed)". Re-created
--    here verbatim from the repo migration (same curve, same admin guard, same
--    audit entry, still skips buyback_override rows).
--
-- Verified after applying: ensure_draw returns a row for 2026-12-07-d0 with
-- draws_at = 2026-12-06 17:00+00, next_key is stable, reprice_cards exists and
-- is executable by authenticated only.
--
-- NOTE: tcg_lottery_next_key is superseded by
-- 20261206201500_lottery_next_key_grace.sql (it keeps the round that just
-- closed for 30 minutes). Replaying this file alone restores the plain
-- "next upcoming slot" behaviour; apply the grace migration after it.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. draw_time — correct timezone orientation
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

  -- timestamptz -> + interval stays timestamptz (date -> timestamp would not)
  return (v_date::timestamp at time zone 'Asia/Bangkok')
    + make_interval(secs => v_i * 86400.0 / v_n);
end $function$;

revoke all on function public.tcg_lottery_draw_time(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. next_key — same expression, same fix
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
    v_t := (v_date::timestamp at time zone 'Asia/Bangkok')
             + make_interval(secs => v_i * 86400.0 / v_n);
    if v_t > p_now then
      return v_date::text || '-d' || v_i::text;
    end if;
  end loop;

  return (v_date + 1)::text || '-d0';
end $function$;

revoke all on function public.tcg_lottery_next_key(timestamptz) from public, anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. ensure_draw — parenthesise the timezone cast (the 400/22007 bug)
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
    -- a row created before this fix may hold the 12h-off instant; repair it once
    if abs(extract(epoch from (v_row.draws_at - public.tcg_lottery_draw_time(p_key)))) > 60 then
      update public.tcg_lottery_draws
        set draws_at = public.tcg_lottery_draw_time(p_key),
            draw_date = (public.tcg_lottery_draw_time(p_key) at time zone 'Asia/Bangkok')::date,
            updated_at = now()
        where key = p_key
        returning * into v_row;
    end if;
    return to_jsonb(v_row);
  end if;

  v_slot := substr(p_key, 12);
  v_draws_at := public.tcg_lottery_draw_time(p_key);
  insert into public.tcg_lottery_draws (key, draw_date, slot, draws_at, status)
    values (p_key, (v_draws_at at time zone 'Asia/Bangkok')::date, v_slot, v_draws_at, 'open')
  on conflict (key) do nothing;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  return to_jsonb(v_row);
end $function$;

revoke all on function public.tcg_lottery_ensure_draw(text) from public, anon, authenticated;
grant execute on function public.tcg_lottery_ensure_draw(text) to anon, authenticated, service_role;

-- trigger_draw: guard a null/malformed key (it used to 400 with a raw NOT NULL
-- violation when the client raced an empty key) and reuse the repaired row.
create or replace function public.tcg_lottery_trigger_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_row public.tcg_lottery_draws;
  v_digits text[];
  i integer;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  if not found then
    perform public.tcg_lottery_ensure_draw(p_key);
    select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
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

revoke all on function public.tcg_lottery_trigger_draw(text) from public, anon, authenticated;
grant execute on function public.tcg_lottery_trigger_draw(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Reset the lottery to a clean slate (authorised by the operator)
-- ---------------------------------------------------------------------------
-- Historical production reset intentionally omitted: migrations must preserve lottery records.

-- ---------------------------------------------------------------------------
-- 5. Card re-pricing (missing from this project entirely)
-- ---------------------------------------------------------------------------
create or replace function public.tcg_card_curve(p_seed integer default 20261130)
returns table(card_id text, rarity_tier text, market_thb numeric, buyback integer)
language sql stable security definer set search_path = public, pg_temp as $$
  with params(tier, base, cap, k) as (values
    ('common',        2.0,     12, 0.70),
    ('uncommon',      4.0,     30, 0.75),
    ('rare',         12.0,    350, 0.80),
    ('ultra',       120.0,   2500, 0.85),
    ('illustration',600.0,  18000, 0.90),
    ('secret',     1800.0, 250000, 1.10)
  ), b as (
    select c.id,
           c.rarity_tier as tier,
           p.base, p.cap, p.k,
           coalesce(rt.buyback_pct, 50) as pct,
           least(0.99999, ((hashtextextended(c.id, p_seed) & 4294967295)::numeric / 4294967296.0)) as u
    from public.tcg_cards c
    join params p on p.tier = c.rarity_tier
    left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
  ), m as (
    select id, tier, round(least(cap, base * power(1.0 / (1.0 - u), k)), 2) as mkt, pct
    from b
  )
  select id, tier, mkt, greatest(1, round(mkt * pct / 100.0))::integer
  from m;
$$;

grant execute on function public.tcg_card_curve(integer) to anon, authenticated, service_role;

create or replace function public.tcg_reprice_cards(p_seed integer default 20261130)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_cards int; v_before_avg numeric; v_after_avg numeric; v_max int;
begin
  if not public.tcg_is_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;

  select count(*), round(avg(buyback_points), 1), max(buyback_points)
    into v_cards, v_before_avg, v_max
  from public.tcg_cards;

  update public.tcg_cards c
  set market_price_thb = k.market_thb,
      buyback_points = k.buyback,
      updated_at = now()
  from public.tcg_card_curve(p_seed) k
  where k.card_id = c.id
    and coalesce(c.buyback_override, false) = false;

  select round(avg(buyback_points), 1) into v_after_avg from public.tcg_cards;

  insert into public.tcg_audit_logs (actor_id, actor_role, action, entity, entity_id, before, after)
  values (auth.uid(), 'admin', 'reprice_cards', 'card', 'all',
          jsonb_build_object('cards', v_cards, 'avg_buyback', v_before_avg, 'max_buyback', v_max),
          jsonb_build_object('cards', v_cards, 'avg_buyback', v_after_avg, 'seed', p_seed));

  return jsonb_build_object('ok', true, 'cards', v_cards,
                            'avg_before', v_before_avg, 'avg_after', v_after_avg);
end $$;

revoke all on function public.tcg_reprice_cards(integer) from public, anon;
grant execute on function public.tcg_reprice_cards(integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. New members get the designed blank avatar, not initials
-- ---------------------------------------------------------------------------
-- 2026-12-06-avatar.webp is a solid charcoal (DESIGN ink #14110D) 256×256 frame
-- with no glyph on it — the UI reads it as a neutral photo placeholder while a
-- member has not uploaded one. Stored as a plain path (the app serves it).
create or replace function public.tcg_handle_new_user()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  base_username text;
  final_username text;
  attempt int := 0;
  meta jsonb := new.raw_user_meta_data;
begin
  base_username := lower(coalesce(meta->>'username', split_part(new.email, '@', 1), 'player'));
  base_username := regexp_replace(base_username, '[^a-zA-Z0-9_.]', '', 'g');
  if length(base_username) < 3 then base_username := 'player' || substr(new.id::text, 1, 6); end if;
  base_username := left(base_username, 20);
  final_username := base_username;
  while exists(select 1 from tcg_profiles where username = final_username) and attempt < 20 loop
    attempt := attempt + 1;
    final_username := base_username || attempt::text;
  end loop;
  insert into tcg_profiles (id, username, display_name, avatar_url, first_name, last_name, nickname, age, role)
  values (
    new.id,
    final_username,
    coalesce(nullif(meta->>'display_name', ''), nullif(meta->>'nickname', ''), initcap(base_username)),
    '/avatars/blank.webp',
    nullif(meta->>'first_name', ''),
    nullif(meta->>'last_name', ''),
    nullif(meta->>'nickname', ''),
    (meta->>'age')::smallint,
    'customer'
  )
  on conflict (id) do nothing;
  insert into tcg_wallets (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end; $function$;

-- Existing members without a photo get the same placeholder (the profile page's
-- "remove avatar" writes NULL, so NULL is the canonical "no custom photo" value).
update public.tcg_profiles
  set avatar_url = '/avatars/blank.webp', updated_at = now()
  where avatar_url is null or btrim(avatar_url) = '';
