-- 2026-12-08 · Ten new Stake-style originals, part 3 of 3: stateful rounds and
-- Tome of Life. Round tables are listed first, then Moles, Dragon Tower,
-- Snakes, Bars, the slot engine and the final grants.

-- ---------------------------------------------------------------------------
-- 11. Multi-step round tables: Moles (7 holes), Dragon Tower (9 rows),
--     Snakes (11 tiles, dice), Bars (5×6 grid).
--     Secret columns (mole holes, dragon eggs, snake tiles) are revoked from
--     the player role: RLS hides rows, not columns.
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_moles_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  moles_count integer not null,
  mole_holes integer[] not null,
  hits integer[] not null default '{}',
  edge_percent numeric not null default 2,
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','busted','cashed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tcg_moles_rounds_idem on public.tcg_moles_rounds (user_id, idempotency_key);
create index if not exists tcg_moles_rounds_open on public.tcg_moles_rounds (user_id, status) where status = 'alive';
alter table public.tcg_moles_rounds enable row level security;
drop policy if exists "own moles read" on public.tcg_moles_rounds;
create policy "own moles read" on public.tcg_moles_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_moles_rounds from anon, authenticated, public;
grant select (id, user_id, idempotency_key, stake_value, points_in, moles_count, hits,
              edge_percent, payout_value, status, created_at, updated_at)
  on public.tcg_moles_rounds to authenticated;
grant all on public.tcg_moles_rounds to service_role;

create table if not exists public.tcg_dragontower_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  difficulty text not null check (difficulty in ('easy','medium','hard','expert','master')),
  egg_positions integer[] not null,
  picks integer[] not null default '{}',
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','busted','cashed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tcg_dragontower_rounds_idem on public.tcg_dragontower_rounds (user_id, idempotency_key);
create index if not exists tcg_dragontower_rounds_open on public.tcg_dragontower_rounds (user_id, status) where status = 'alive';
alter table public.tcg_dragontower_rounds enable row level security;
drop policy if exists "own dragontower read" on public.tcg_dragontower_rounds;
create policy "own dragontower read" on public.tcg_dragontower_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_dragontower_rounds from anon, authenticated, public;
grant select (id, user_id, idempotency_key, stake_value, points_in, difficulty, picks,
              payout_value, status, created_at, updated_at)
  on public.tcg_dragontower_rounds to authenticated;
grant all on public.tcg_dragontower_rounds to service_role;

create table if not exists public.tcg_snakes_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  difficulty text not null check (difficulty in ('easy','medium','hard','expert','master')),
  snake_tiles integer[] not null,
  position integer not null default 0,
  rolls integer[] not null default '{}',
  multiplier numeric not null default 1,
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','busted','cashed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tcg_snakes_rounds_idem on public.tcg_snakes_rounds (user_id, idempotency_key);
create index if not exists tcg_snakes_rounds_open on public.tcg_snakes_rounds (user_id, status) where status = 'alive';
alter table public.tcg_snakes_rounds enable row level security;
drop policy if exists "own snakes read" on public.tcg_snakes_rounds;
create policy "own snakes read" on public.tcg_snakes_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_snakes_rounds from anon, authenticated, public;
grant select (id, user_id, idempotency_key, stake_value, points_in, difficulty, position,
              rolls, multiplier, payout_value, status, created_at, updated_at)
  on public.tcg_snakes_rounds to authenticated;
grant all on public.tcg_snakes_rounds to service_role;

create table if not exists public.tcg_bars_rounds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  stake_value bigint not null,
  points_in bigint not null default 0,
  difficulty text not null check (difficulty in ('easy','medium','hard','expert')),
  cells_count integer not null,
  bar_faces integer[] not null,
  picks integer[] not null default '{}',
  payout_value bigint not null default 0,
  status text not null default 'alive' check (status in ('alive','cashed','busted','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists tcg_bars_rounds_idem on public.tcg_bars_rounds (user_id, idempotency_key);
create index if not exists tcg_bars_rounds_open on public.tcg_bars_rounds (user_id, status) where status = 'alive';
alter table public.tcg_bars_rounds enable row level security;
drop policy if exists "own bars read" on public.tcg_bars_rounds;
create policy "own bars read" on public.tcg_bars_rounds
  for select using (user_id = auth.uid() or public.tcg_is_staff());
revoke all on public.tcg_bars_rounds from anon, authenticated, public;
grant select (id, user_id, idempotency_key, stake_value, points_in, difficulty, cells_count,
              picks, payout_value, status, created_at, updated_at)
  on public.tcg_bars_rounds to authenticated;
grant all on public.tcg_bars_rounds to service_role;

-- ---------------------------------------------------------------------------
-- 12. Moles RPCs
-- ---------------------------------------------------------------------------
create or replace function public.tcg_moles_start(
  p_points bigint, p_moles integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_moles_rounds; v_min bigint; v_max bigint;
  v_holes integer[];
begin
  v_uid := public.tcg_game_guard('moles', 'moles_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':moles:' || p_idem, 0));

  select * into v_cached from public.tcg_moles_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'moles', v_cached.moles_count, 'hits', to_jsonb(v_cached.hits), 'status', v_cached.status,
      'replayed', true);
  end if;

  -- replaced round: untouched refunds, played forfeits
  for v_cached in select * from public.tcg_moles_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.hits) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'moles', v_cached.idempotency_key,
        'moles refund (round replaced)');
      update public.tcg_moles_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_moles_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'moles', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'moles', 'won', false,
          'stake_value', v_cached.stake_value, 'moles', v_cached.moles_count,
          'hits', cardinality(v_cached.hits), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'moles';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_moles is null or p_moles < 1 or p_moles > 6 then raise exception 'INVALID_MOLES' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  select array_agg(p) into v_holes
    from (select p from generate_series(0, 6) as p
          order by public.tcg_rand_int(1000000) limit p_moles) s;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'moles', p_idem);
  insert into public.tcg_moles_rounds (user_id, idempotency_key, stake_value, points_in,
    moles_count, mole_holes, hits, edge_percent)
  values (v_uid, p_idem, p_points, p_points, p_moles, v_holes, '{}'::integer[],
    (v_cfg->>'edge')::numeric)
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'moles', p_moles, 'hits', '[]'::jsonb, 'status', 'alive', 'multiplier', 1,
    'next_multiplier', public.tcg_moles_multiplier(p_moles, 1),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_moles_pick(p_round_id uuid, p_hole integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_moles_rounds; v_k integer; v_mult numeric;
  v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_moles_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_k := cardinality(v_r.hits);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', public.tcg_moles_multiplier(v_r.moles_count, v_k), 'payout_value', v_r.payout_value,
      'mole_holes', case when v_r.status in ('busted','cashed') then v_r.mole_holes else null end);
  end if;

  if p_hole is null or p_hole < 0 or p_hole > 6 then raise exception 'HOLE_OUT_OF_RANGE' using errcode = '22023'; end if;
  if p_hole = any (v_r.hits) then raise exception 'HOLE_ALREADY_PICKED' using errcode = '22023'; end if;

  if p_hole = any (v_r.mole_holes) then
    v_mult := public.tcg_moles_multiplier(v_r.moles_count, v_k);
    update public.tcg_moles_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'moles', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'moles', 'won', false, 'stake_value', v_r.stake_value,
        'moles', v_r.moles_count, 'hits', v_k, 'hit_hole', p_hole, 'multiplier', v_mult))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'hit_hole', p_hole,
      'mole_holes', v_r.mole_holes, 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', v_mult, 'payout_value', 0, 'stake_value', v_r.stake_value);
  end if;

  v_r.hits := v_r.hits || p_hole;
  v_k := v_k + 1;
  v_mult := public.tcg_moles_multiplier(v_r.moles_count, v_k);

  -- clearing every safe hole pays the top rung straight away
  if v_k >= 7 - v_r.moles_count then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'moles', v_r.idempotency_key,
      'moles full clear x' || v_mult);
    update public.tcg_moles_rounds set hits = v_r.hits, status = 'cashed', payout_value = v_payout,
      updated_at = now() where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'moles', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
      true, jsonb_build_object('ok', true, 'game', 'moles', 'won', true, 'stake_value', v_r.stake_value,
        'moles', v_r.moles_count, 'hits', v_k, 'multiplier', v_mult, 'auto_cash', true))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', v_mult, 'payout_points', v_payout, 'mole_holes', v_r.mole_holes,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  update public.tcg_moles_rounds set hits = v_r.hits, updated_at = now() where id = v_r.id;
  return jsonb_build_object('ok', true, 'status', 'alive', 'hits', v_r.hits, 'hits_count', v_k,
    'multiplier', v_mult, 'next_multiplier', public.tcg_moles_multiplier(v_r.moles_count, v_k + 1),
    'potential', floor(v_r.stake_value * v_mult), 'stake_value', v_r.stake_value);
end $function$;

create or replace function public.tcg_moles_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_r public.tcg_moles_rounds; v_k integer;
  v_mult numeric; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_moles_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_k := cardinality(v_r.hits);
  v_mult := public.tcg_moles_multiplier(v_r.moles_count, v_k);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'hits', v_r.hits, 'hits_count', v_k,
      'multiplier', v_mult, 'payout_value', v_r.payout_value);
  end if;

  if v_k = 0 then
    perform public.tcg_payout_points(v_uid, v_r.stake_value, 'moles', v_r.idempotency_key,
      'moles refund (cancelled)');
    update public.tcg_moles_rounds set status = 'cancelled', payout_value = v_r.stake_value,
      updated_at = now() where id = v_r.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'refunded', true,
      'hits_count', 0, 'multiplier', 1, 'payout_points', v_r.stake_value,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_payout := floor(v_r.stake_value * v_mult);
  perform public.tcg_payout_points(v_uid, v_payout, 'moles', v_r.idempotency_key, 'moles cash-out x' || v_mult);
  update public.tcg_moles_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
    where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'moles', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
    true, jsonb_build_object('ok', true, 'game', 'moles', 'won', true, 'stake_value', v_r.stake_value,
      'moles', v_r.moles_count, 'hits', v_k, 'multiplier', v_mult))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'hits', v_r.hits, 'hits_count', v_k,
    'multiplier', v_mult, 'payout_points', v_payout, 'mole_holes', v_r.mole_holes,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 13. Dragon Tower RPCs — nine rows, eggs vs skulls
-- ---------------------------------------------------------------------------
create or replace function public.tcg_dragontower_start(
  p_points bigint, p_difficulty text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_dragontower_rounds; v_min bigint; v_max bigint;
  v_cols integer; v_safe integer; v_row integer; v_p integer; v_map integer[] := '{}'::integer[];
  v_skulls integer[]; v_rows jsonb := '[]'::jsonb;
begin
  v_uid := public.tcg_game_guard('dragontower', 'dragontower_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':dragontower:' || p_idem, 0));

  select * into v_cached from public.tcg_dragontower_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'difficulty', v_cached.difficulty, 'picks', to_jsonb(v_cached.picks),
      'status', v_cached.status, 'replayed', true);
  end if;

  for v_cached in select * from public.tcg_dragontower_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.picks) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'dragontower', v_cached.idempotency_key,
        'dragontower refund (round replaced)');
      update public.tcg_dragontower_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_dragontower_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'dragontower', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'dragontower', 'won', false,
          'stake_value', v_cached.stake_value, 'difficulty', v_cached.difficulty,
          'row', cardinality(v_cached.picks), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'dragontower';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_difficulty not in ('easy','medium','hard','expert','master') then
    raise exception 'INVALID_DIFFICULTY' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  -- egg_positions is a fixed-stride 0/1 map: 9 rows x cols tiles, row r tile t
  -- at (r - 1) * cols + t + 1, 1 = skull. Every row gets exactly (cols - safe)
  -- skulls, so easy reads 4 tiles / 3 eggs and master 4 tiles / 1 egg on all
  -- nine rows -- no row is ever all-safe. The old generator stored the safe
  -- tile indices instead, which both inverted the odds and ran short.
  v_cols := public.tcg_dragontower_cols(p_difficulty);
  v_safe := public.tcg_dragontower_safe(p_difficulty);
  for v_row in 1 .. 9 loop
    select array_agg(p) into v_skulls from (
      select p from generate_series(0, v_cols - 1) as p
      order by public.tcg_rand_int(1000000) limit v_cols - v_safe) s;
    for v_p in 0 .. v_cols - 1 loop
      v_map := v_map || (case when v_p = any (v_skulls) then 1 else 0 end);
    end loop;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object('row', v_row, 'tiles', v_cols, 'eggs', v_safe));
  end loop;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'dragontower', p_idem);
  insert into public.tcg_dragontower_rounds (user_id, idempotency_key, stake_value, points_in,
    difficulty, egg_positions, picks)
  values (v_uid, p_idem, p_points, p_points, p_difficulty, v_map, '{}'::integer[])
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'difficulty', p_difficulty, 'columns', v_cols, 'safe', v_safe, 'picks', '[]'::jsonb,
    'status', 'alive', 'multiplier', 1, 'rows', v_rows,
    'next_multiplier', public.tcg_dragontower_multiplier(p_difficulty, 1),
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_dragontower_pick(p_round_id uuid, p_tile integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_dragontower_rounds; v_row integer;
  v_cols integer; v_mult numeric; v_payout bigint; v_skulls integer[]; v_cleared integer[];
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_dragontower_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_row := cardinality(v_r.picks);
  v_cols := public.tcg_dragontower_cols(v_r.difficulty);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'picks', v_r.picks, 'row', v_row,
      'multiplier', public.tcg_dragontower_multiplier(v_r.difficulty, v_row),
      'payout_value', v_r.payout_value,
      'egg_positions', case when v_r.status = 'busted' then v_r.egg_positions else null end);
  end if;

  if p_tile is null or p_tile < 0 or p_tile >= v_cols then raise exception 'TILE_OUT_OF_RANGE' using errcode = '22023'; end if;

  -- skull map is fixed stride: row v_row tile t lives at v_row * v_cols + t + 1
  v_skulls := coalesce(v_r.egg_positions[(v_row * v_cols + 1) : (v_row * v_cols + v_cols)], '{}');

  if coalesce(v_skulls[p_tile + 1], 0) = 1 then
    v_mult := public.tcg_dragontower_multiplier(v_r.difficulty, v_row);
    update public.tcg_dragontower_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'dragontower', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'dragontower', 'won', false, 'stake_value', v_r.stake_value,
        'difficulty', v_r.difficulty, 'row', v_row, 'hit_tile', p_tile, 'multiplier', v_mult))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'hit_tile', p_tile,
      'row', v_row, 'egg_positions', v_r.egg_positions, 'picks', v_r.picks,
      'multiplier', v_mult, 'payout_value', 0);
  end if;

  v_r.picks := v_r.picks || p_tile;
  v_row := v_row + 1;
  v_mult := public.tcg_dragontower_multiplier(v_r.difficulty, v_row);

  if v_row >= 9 then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'dragontower', v_r.idempotency_key,
      'dragontower summit x' || v_mult);
    update public.tcg_dragontower_rounds set picks = v_r.picks, status = 'cashed',
      payout_value = v_payout, updated_at = now() where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'dragontower', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout,
      v_payout, true, jsonb_build_object('ok', true, 'game', 'dragontower', 'won', true,
        'stake_value', v_r.stake_value, 'difficulty', v_r.difficulty, 'row', v_row,
        'multiplier', v_mult, 'auto_cash', true))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'picks', v_r.picks, 'row', v_row,
      'multiplier', v_mult, 'payout_points', v_payout, 'egg_positions', v_r.egg_positions,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  update public.tcg_dragontower_rounds set picks = v_r.picks, updated_at = now() where id = v_r.id;
  -- reveal only the row just cleared; the next row stays facedown so a modified
  -- client cannot read where the skulls are
  v_cleared := coalesce(v_r.egg_positions[((v_row - 1) * v_cols + 1) : ((v_row - 1) * v_cols + v_cols)], '{}');
  return jsonb_build_object('ok', true, 'status', 'alive', 'picks', v_r.picks, 'row', v_row,
    'multiplier', v_mult, 'next_multiplier', public.tcg_dragontower_multiplier(v_r.difficulty, v_row + 1),
    'potential', floor(v_r.stake_value * v_mult), 'stake_value', v_r.stake_value,
    'cleared_skulls', to_jsonb(v_cleared));
end $function$;

create or replace function public.tcg_dragontower_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_r public.tcg_dragontower_rounds; v_row integer;
  v_mult numeric; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_dragontower_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_row := cardinality(v_r.picks);
  v_mult := public.tcg_dragontower_multiplier(v_r.difficulty, v_row);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'picks', v_r.picks, 'row', v_row,
      'multiplier', v_mult, 'payout_value', v_r.payout_value);
  end if;

  if v_row = 0 then
    perform public.tcg_payout_points(v_uid, v_r.stake_value, 'dragontower', v_r.idempotency_key,
      'dragontower refund (cancelled)');
    update public.tcg_dragontower_rounds set status = 'cancelled', payout_value = v_r.stake_value,
      updated_at = now() where id = v_r.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'refunded', true, 'row', 0,
      'multiplier', 1, 'payout_points', v_r.stake_value,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_payout := floor(v_r.stake_value * v_mult);
  perform public.tcg_payout_points(v_uid, v_payout, 'dragontower', v_r.idempotency_key,
    'dragontower cash-out x' || v_mult);
  update public.tcg_dragontower_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
    where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'dragontower', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout,
    v_payout, true, jsonb_build_object('ok', true, 'game', 'dragontower', 'won', true,
      'stake_value', v_r.stake_value, 'difficulty', v_r.difficulty, 'row', v_row, 'multiplier', v_mult))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'picks', v_r.picks, 'row', v_row,
    'multiplier', v_mult, 'payout_points', v_payout, 'egg_positions', v_r.egg_positions,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 14. Snakes RPCs — two dice sum mod 11 walks the board; land on a snake and
--     the round ends. Each safe tile multiplies the running stake.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_snakes_start(
  p_points bigint, p_difficulty text, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_snakes_rounds; v_min bigint; v_max bigint;
  v_count integer; v_snakes integer[];
begin
  v_uid := public.tcg_game_guard('snakes', 'snakes_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':snakes:' || p_idem, 0));

  select * into v_cached from public.tcg_snakes_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'difficulty', v_cached.difficulty, 'status', v_cached.status, 'replayed', true);
  end if;

  for v_cached in select * from public.tcg_snakes_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.rolls) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'snakes', v_cached.idempotency_key,
        'snakes refund (round replaced)');
      update public.tcg_snakes_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_snakes_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'snakes', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'snakes', 'won', false,
          'stake_value', v_cached.stake_value, 'difficulty', v_cached.difficulty,
          'rolls', cardinality(v_cached.rolls), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'snakes';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_difficulty not in ('easy','medium','hard','expert','master') then
    raise exception 'INVALID_DIFFICULTY' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  v_count := public.tcg_snakes_count(p_difficulty);
  select array_agg(p) into v_snakes
    from (select p from generate_series(0, 10) as p
          order by public.tcg_rand_int(1000000) limit v_count) s;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'snakes', p_idem);
  insert into public.tcg_snakes_rounds (user_id, idempotency_key, stake_value, points_in,
    difficulty, snake_tiles, position, rolls)
  values (v_uid, p_idem, p_points, p_points, p_difficulty, v_snakes, 0, '{}'::integer[])
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'difficulty', p_difficulty, 'snakes', v_count, 'position', 0, 'rolls', '[]'::jsonb,
    'multiplier', 1, 'status', 'alive',
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_snakes_roll(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_snakes_rounds; v_d1 integer; v_d2 integer;
  v_step integer; v_next integer; v_mult numeric; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_snakes_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'position', v_r.position,
      'rolls', v_r.rolls, 'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value,
      'snake_tiles', case when v_r.status in ('busted','cashed') then v_r.snake_tiles else null end);
  end if;

  v_d1 := public.tcg_rand_int(6);
  v_d2 := public.tcg_rand_int(6);
  v_step := (v_d1 + v_d2) % 11;
  -- a step of zero would never advance: treat it as a full lap of the board
  if v_step = 0 then v_step := 11; end if;
  v_next := v_r.position + v_step;
  -- board tiles repeat every 11; keep the running tile index for the multiplier table
  v_r.rolls := v_r.rolls || (v_d1 * 10 + v_d2);
  v_next := v_next;

  update public.tcg_snakes_rounds set rolls = v_r.rolls, position = v_next, updated_at = now()
    where id = v_r.id;

  if ((v_next - 1) % 11) + 1 = any (
      select s + 1 from unnest(v_r.snake_tiles) s) then
    update public.tcg_snakes_rounds set status = 'busted', payout_value = 0, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, 0, 0, false,
      jsonb_build_object('ok', true, 'game', 'snakes', 'won', false, 'stake_value', v_r.stake_value,
        'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'position', v_next,
        'multiplier', v_r.multiplier))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'busted', 'dice', jsonb_build_array(v_d1, v_d2),
      'position', v_next, 'rolls', v_r.rolls, 'snake_tiles', v_r.snake_tiles,
      'multiplier', v_r.multiplier, 'payout_value', 0);
  end if;

  v_mult := round(v_r.multiplier * public.tcg_snakes_multiplier(v_r.difficulty, ((v_next - 1) % 11) + 1), 4);
  update public.tcg_snakes_rounds set multiplier = v_mult, updated_at = now()
    where id = v_r.id returning * into v_r;

  if cardinality(v_r.rolls) >= 5 then
    v_payout := floor(v_r.stake_value * v_mult);
    perform public.tcg_payout_points(v_uid, v_payout, 'snakes', v_r.idempotency_key, 'snakes x' || v_mult);
    update public.tcg_snakes_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
      where id = v_r.id returning * into v_r;
    insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
      cards_in, payout_points, payout_value, won, detail)
    values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
      true, jsonb_build_object('ok', true, 'game', 'snakes', 'won', true, 'stake_value', v_r.stake_value,
        'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'multiplier', v_mult,
        'auto_cash', true))
    on conflict (user_id, game, idempotency_key) do nothing;
    return jsonb_build_object('ok', true, 'status', 'cashed', 'dice', jsonb_build_array(v_d1, v_d2),
      'position', v_next, 'rolls', v_r.rolls, 'snake_tiles', v_r.snake_tiles,
      'multiplier', v_mult, 'payout_points', v_payout,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  return jsonb_build_object('ok', true, 'status', 'alive', 'dice', jsonb_build_array(v_d1, v_d2),
    'position', v_next, 'rolls', v_r.rolls, 'multiplier', v_mult,
    'potential', floor(v_r.stake_value * v_mult), 'stake_value', v_r.stake_value,
    'rolls_left', 5 - cardinality(v_r.rolls));
end $function$;

create or replace function public.tcg_snakes_cashout(p_round_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare v_uid uuid := auth.uid(); v_r public.tcg_snakes_rounds; v_payout bigint;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_snakes_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'position', v_r.position,
      'rolls', v_r.rolls, 'multiplier', v_r.multiplier, 'payout_value', v_r.payout_value);
  end if;

  if cardinality(v_r.rolls) = 0 then
    perform public.tcg_payout_points(v_uid, v_r.stake_value, 'snakes', v_r.idempotency_key,
      'snakes refund (cancelled)');
    update public.tcg_snakes_rounds set status = 'cancelled', payout_value = v_r.stake_value,
      updated_at = now() where id = v_r.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled', 'refunded', true,
      'multiplier', 1, 'payout_points', v_r.stake_value,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_payout := floor(v_r.stake_value * v_r.multiplier);
  perform public.tcg_payout_points(v_uid, v_payout, 'snakes', v_r.idempotency_key, 'snakes cash-out x' || v_r.multiplier);
  update public.tcg_snakes_rounds set status = 'cashed', payout_value = v_payout, updated_at = now()
    where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'snakes', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
    true, jsonb_build_object('ok', true, 'game', 'snakes', 'won', true, 'stake_value', v_r.stake_value,
      'difficulty', v_r.difficulty, 'rolls', cardinality(v_r.rolls), 'multiplier', v_r.multiplier))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'position', v_r.position, 'rolls', v_r.rolls,
    'multiplier', v_r.multiplier, 'payout_points', v_payout, 'snake_tiles', v_r.snake_tiles,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 15. Bars — one 5×6 grid of faces; a round claims N cells and pays the sum of
--     the N faces revealed under them.
-- ---------------------------------------------------------------------------
create or replace function public.tcg_bars_start(
  p_points bigint, p_difficulty text, p_cells integer, p_idem text, p_legal_confirmed boolean
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid; v_cfg jsonb; v_cached public.tcg_bars_rounds; v_min bigint; v_max bigint;
  v_faces integer[]; v_i integer;
begin
  v_uid := public.tcg_game_guard('bars', 'bars_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':bars:' || p_idem, 0));

  select * into v_cached from public.tcg_bars_rounds r
    where r.user_id = v_uid and r.idempotency_key = p_idem;
  if found then
    return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', v_cached.stake_value,
      'difficulty', v_cached.difficulty, 'cells', v_cached.cells_count, 'status', v_cached.status,
      'picks', to_jsonb(v_cached.picks), 'replayed', true);
  end if;

  for v_cached in select * from public.tcg_bars_rounds r
    where r.user_id = v_uid and r.status = 'alive' for update
  loop
    if cardinality(v_cached.picks) = 0 then
      perform public.tcg_payout_points(v_uid, v_cached.stake_value, 'bars', v_cached.idempotency_key,
        'bars refund (round replaced)');
      update public.tcg_bars_rounds set status = 'cancelled', payout_value = v_cached.stake_value,
        updated_at = now() where id = v_cached.id;
    else
      update public.tcg_bars_rounds set status = 'busted', payout_value = 0, updated_at = now()
        where id = v_cached.id;
      insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
        cards_in, payout_points, payout_value, won, detail)
      values (v_uid, 'bars', v_cached.idempotency_key, v_cached.stake_value, v_cached.points_in,
        0, 0, 0, false, jsonb_build_object('ok', true, 'game', 'bars', 'won', false,
          'stake_value', v_cached.stake_value, 'difficulty', v_cached.difficulty,
          'cells', v_cached.cells_count, 'picks', cardinality(v_cached.picks), 'abandoned', true))
      on conflict (user_id, game, idempotency_key) do nothing;
    end if;
  end loop;

  v_cfg := public.tcg_new_originals_config()->'bars';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if p_difficulty not in ('easy','medium','hard','expert') then
    raise exception 'INVALID_DIFFICULTY' using errcode = '22023';
  end if;
  if p_cells is null or p_cells < 1 or p_cells > 5 then raise exception 'INVALID_CELLS' using errcode = '22023'; end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  v_faces := '{}';
  for v_i in 1 .. 30 loop
    v_faces := v_faces || public.tcg_pick_weighted(array[34,28,21,10,6,1]);
  end loop;

  perform public.tcg_stake_take(v_uid, '{}'::uuid[], p_points, 'bars', p_idem);
  insert into public.tcg_bars_rounds (user_id, idempotency_key, stake_value, points_in,
    difficulty, cells_count, bar_faces, picks)
  values (v_uid, p_idem, p_points, p_points, p_difficulty, p_cells, v_faces, '{}'::integer[])
  returning * into v_cached;

  return jsonb_build_object('ok', true, 'round_id', v_cached.id, 'stake_value', p_points,
    'difficulty', p_difficulty, 'cells', p_cells, 'picks', '[]'::jsonb, 'status', 'alive',
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

create or replace function public.tcg_bars_pick(p_round_id uuid, p_cell integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  v_uid uuid := auth.uid(); v_r public.tcg_bars_rounds; v_face integer; v_sum numeric := 0;
  v_k integer; v_payout bigint; v_i integer;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  select * into v_r from public.tcg_bars_rounds r
    where r.id = p_round_id and r.user_id = v_uid for update;
  if not found then raise exception 'ROUND_NOT_FOUND' using errcode = '22023'; end if;
  v_k := cardinality(v_r.picks);

  if v_r.status <> 'alive' then
    return jsonb_build_object('ok', true, 'status', v_r.status, 'picks', v_r.picks,
      'faces', v_r.bar_faces, 'payout_value', v_r.payout_value);
  end if;

  if p_cell is null or p_cell < 0 or p_cell > 29 then raise exception 'CELL_OUT_OF_RANGE' using errcode = '22023'; end if;
  if p_cell = any (v_r.picks) then raise exception 'CELL_ALREADY_PICKED' using errcode = '22023'; end if;

  v_face := v_r.bar_faces[p_cell + 1];
  v_r.picks := v_r.picks || p_cell;
  v_k := v_k + 1;
  for v_i in 1 .. cardinality(v_r.picks) loop
    v_sum := v_sum + public.tcg_bars_multiplier(v_r.difficulty, v_r.cells_count,
                 v_r.bar_faces[v_r.picks[v_i] + 1]);
  end loop;

  if v_k < v_r.cells_count then
    update public.tcg_bars_rounds set picks = v_r.picks, updated_at = now() where id = v_r.id;
    return jsonb_build_object('ok', true, 'status', 'alive', 'picks', v_r.picks, 'cell', p_cell,
      'face', v_face, 'multiplier', round(v_sum, 2),
      'potential', floor(v_r.stake_value * v_sum), 'stake_value', v_r.stake_value,
      'picks_left', v_r.cells_count - v_k);
  end if;

  v_payout := floor(v_r.stake_value * v_sum);
  perform public.tcg_payout_points(v_uid, v_payout, 'bars', v_r.idempotency_key, 'bars x' || round(v_sum, 2));
  update public.tcg_bars_rounds set picks = v_r.picks, status = 'cashed', payout_value = v_payout,
    updated_at = now() where id = v_r.id returning * into v_r;
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'bars', v_r.idempotency_key, v_r.stake_value, v_r.points_in, 0, v_payout, v_payout,
    round(v_sum, 2) > 1, jsonb_build_object('ok', true, 'game', 'bars', 'won', round(v_sum,2) > 1,
      'stake_value', v_r.stake_value, 'difficulty', v_r.difficulty, 'cells', v_r.cells_count,
      'picks', v_r.picks, 'multiplier', round(v_sum, 2)))
  on conflict (user_id, game, idempotency_key) do nothing;
  return jsonb_build_object('ok', true, 'status', 'cashed', 'picks', v_r.picks, 'cell', p_cell,
    'face', v_face, 'faces', v_r.bar_faces, 'multiplier', round(v_sum, 2),
    'payout_points', v_payout, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
end $function$;

-- ---------------------------------------------------------------------------
-- 16. Tome of Life — 5×3, 20 paylines, wilds double the line, healer scatters
--     pay and grant 15 free spins whose total is tripled (retrigger to 180).
--
--     The reels are a table of five 60-stop strips, not a function: the strip
--     composition is what the 97.8% RTP was fitted against, and a 60-stop reel
--     is the only shape the CHECK accepts. An earlier 59-stop design was off by
--     one stop per reel and paid a 10.6% bonus trigger instead of 1.75%.
--
--     The whole round — base spin, free-spin run, payout — resolves inside one
--     call. The strips are never pre-drawn into a client-readable place.
-- ---------------------------------------------------------------------------
create table if not exists public.tcg_tome_reels (
  reel integer primary key check (reel between 1 and 5),
  strip text[] not null check (cardinality(strip) = 60)
);

alter table public.tcg_tome_reels enable row level security;
revoke all on public.tcg_tome_reels from public, anon, authenticated;

-- purple_skull is 16/14/14/14/16 so every strip is exactly 60 stops; healer is
-- 1/2/2/2/1 which puts the 3+ scatter trigger at 1.75% per spin.
insert into public.tcg_tome_reels (reel, strip) values
  (1, string_to_array(repeat('purple_skull,', 16) || repeat('red_skull,', 11) || repeat('blue_skull,', 9) ||
      repeat('green_skull,', 7) || repeat('purple_rune,', 4) || repeat('red_rune,', 3) ||
      repeat('blue_rune,', 3) || repeat('green_rune,', 2) || 'tome,tome,wild,wild,healer', ',')),
  (2, string_to_array(repeat('purple_skull,', 14) || repeat('red_skull,', 11) || repeat('blue_skull,', 9) ||
      repeat('green_skull,', 8) || repeat('purple_rune,', 4) || repeat('red_rune,', 3) ||
      repeat('blue_rune,', 3) || repeat('green_rune,', 2) || 'tome,tome,wild,wild,healer,healer', ',')),
  (3, string_to_array(repeat('purple_skull,', 14) || repeat('red_skull,', 11) || repeat('blue_skull,', 10) ||
      repeat('green_skull,', 7) || repeat('purple_rune,', 4) || repeat('red_rune,', 3) ||
      repeat('blue_rune,', 3) || repeat('green_rune,', 2) || 'tome,tome,wild,wild,healer,healer', ',')),
  (4, string_to_array(repeat('purple_skull,', 14) || repeat('red_skull,', 11) || repeat('blue_skull,', 9) ||
      repeat('green_skull,', 8) || repeat('purple_rune,', 4) || repeat('red_rune,', 3) ||
      repeat('blue_rune,', 3) || repeat('green_rune,', 2) || 'tome,tome,wild,wild,healer,healer', ',')),
  (5, string_to_array(repeat('purple_skull,', 16) || repeat('red_skull,', 11) || repeat('blue_skull,', 9) ||
      repeat('green_skull,', 7) || repeat('purple_rune,', 4) || repeat('red_rune,', 3) ||
      repeat('blue_rune,', 3) || repeat('green_rune,', 2) || 'tome,tome,wild,wild,healer', ','))
on conflict (reel) do update set strip = excluded.strip;

create or replace function public.tcg_tome_lines()
returns text[] language sql immutable set search_path = public, pg_temp as $tome$
  select array[
    '1,1,1,1,1','0,0,0,0,0','2,2,2,2,2','0,1,2,1,0','2,1,0,1,2',
    '0,0,1,2,2','2,2,1,0,0','1,2,2,2,1','1,0,0,0,1','1,2,1,0,1',
    '0,1,1,1,0','2,1,1,1,2','1,1,0,1,1','1,1,2,1,1','0,1,0,1,0',
    '2,1,2,1,2','1,0,1,0,1','1,2,1,2,1','0,2,0,2,0','2,0,2,0,2'
  ];
$tome$;

/**
 * Paytable: symbol -> ascending run pays in units of the 20-line bet.
 * tomе runs from 2 (its 2-kind is worth more than a 3-kind of anything else),
 * every other symbol from 3. Fitted by full-game Monte Carlo against these
 * exact strips: 10 x 100k spin batch means, trimmed two each end, then one
 * linear rescale (RTP is linear in the paytable) to land on 97.8%.
 */
create or replace function public.tcg_tome_paytable()
returns jsonb language sql immutable set search_path = public, pg_temp as $tome$
  select jsonb_build_object(
    'green_rune', array[0.2313,1.1567,3.7014],
    'blue_rune', array[0.1851,0.9254,3.7014],
    'red_rune', array[0.1851,0.9254,3.7014],
    'purple_rune', array[0.0925,0.6941,2.7761],
    'green_skull', array[0.0925,1.1567,3.7014],
    'blue_skull', array[0.0925,0.9254,3.7014],
    'red_skull', array[0.0925,0.6941,2.7761],
    'purple_skull', array[0.0463,0.3701,1.388],
    'tome', array[0.4626,9.2535,46.2677,185.0711]
  );
$tome$;

/**
 * Resolve one 5×3 spin. Returns the 3×5 grid (rows of reels), the line wins,
 * the scatter count and the spin's total in bet units. Pure: the caller decides
 * what the total is worth (base bet, ×3 in free spins).
 */
create or replace function public.tcg_tome_spin()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $tome$
declare
  v_lines text[]; v_pay jsonb;
  v_grid text[][] := array[array['','','','',''], array['','','','',''], array['','','','','']];
  v_row integer; v_reel integer; v_strip text[]; v_idx integer;
  v_line text[]; v_syms text[]; v_first text; v_run integer; v_wilds integer;
  v_tab jsonb; v_win numeric; v_total numeric := 0; v_scatter integer := 0;
  v_wins jsonb := '[]'; v_r integer;
begin
  v_lines := public.tcg_tome_lines();
  v_pay := public.tcg_tome_paytable();

  for v_reel in 1 .. 5 loop
    select strip into v_strip from public.tcg_tome_reels where reel = v_reel;
    v_idx := public.tcg_rand_int(60);
    for v_row in 1 .. 3 loop
      v_grid[v_row][v_reel] := v_strip[((v_idx + v_row - 2) % 60) + 1];
    end loop;
  end loop;

  for v_reel in 1 .. 5 loop
    for v_row in 1 .. 3 loop
      if v_grid[v_row][v_reel] = 'healer' then v_scatter := v_scatter + 1; end if;
    end loop;
  end loop;

  for v_r in 1 .. 20 loop
    v_line := string_to_array(v_lines[v_r], ',');
    v_syms := array[]::text[];
    for v_reel in 1 .. 5 loop
      v_syms := v_syms || v_grid[(v_line[v_reel]::int) + 1][v_reel];
    end loop;

    v_first := '';
    for v_reel in 1 .. 5 loop
      if v_syms[v_reel] not in ('wild','healer') then v_first := v_syms[v_reel]; exit; end if;
    end loop;
    if v_first = '' then continue; end if;

    v_run := 0; v_wilds := 0;
    for v_reel in 1 .. 5 loop
      if v_syms[v_reel] = v_first then
        v_run := v_run + 1;
      elsif v_syms[v_reel] = 'wild' then
        v_run := v_run + 1; v_wilds := v_wilds + 1;
      else
        exit;
      end if;
    end loop;

    v_tab := v_pay -> v_first;
    if v_first = 'tome' then
      if v_run < 2 then continue; end if;
      v_win := (v_tab ->> (v_run - 2))::numeric;
    else
      if v_run < 3 then continue; end if;
      v_win := (v_tab ->> (v_run - 3))::numeric;
    end if;
    v_win := v_win * power(2, v_wilds);
    v_total := v_total + v_win;
    v_wins := v_wins || jsonb_build_array(jsonb_build_object('line', v_r, 'symbol', v_first,
      'run', v_run, 'wilds', v_wilds, 'mult', round(v_win, 3)));
  end loop;

  if v_scatter >= 3 then
    v_total := v_total + (case v_scatter when 3 then 2 when 4 then 6 else 50 end);
  end if;

  return jsonb_build_object('grid', to_jsonb(v_grid), 'wins', v_wins,
    'scatters', v_scatter, 'win', round(v_total, 3));
end $tome$;

create or replace function public.tcg_tome_play(p_points bigint, p_bonus boolean, p_idem text, p_legal_confirmed boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $tome$
declare
  v_uid uuid; v_cfg jsonb; v_min bigint; v_max bigint;
  v_spin jsonb; v_base numeric; v_fs_win numeric := 0; v_played integer := 0; v_fs_left integer;
  v_mult numeric; v_payout bigint; v_detail jsonb; v_cost bigint; v_fs jsonb := '[]';
  v_buy boolean := coalesce(p_bonus, false); v_spin_win numeric;
begin
  v_uid := public.tcg_game_guard('tome', 'tome_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  if p_legal_confirmed is distinct from true then
    raise exception 'LEGAL_CONFIRMATION_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':tome:' || p_idem, 0));

  select detail into v_detail from public.tcg_game_rounds
    where user_id = v_uid and game = 'tome' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
      'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  v_cfg := public.tcg_new_originals_config()->'tome';
  v_min := (public.tcg_stake_config()->>'min_points')::bigint;
  v_max := (v_cfg->>'max_stake')::bigint;
  if v_buy and not (v_cfg->>'bonus_buy')::boolean then
    raise exception 'BONUS_BUY_DISABLED' using errcode = '22023';
  end if;
  if coalesce(p_points, 0) < v_min then raise exception 'POINTS_BELOW_MIN' using errcode = '22023'; end if;
  if p_points > v_max then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;

  v_cost := case when v_buy then floor(p_points * 37) else p_points end;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'tome', p_idem);

  if v_buy then
    v_base := 0; v_fs_left := 15;
  else
    v_spin := public.tcg_tome_spin();
    v_base := (v_spin->>'win')::numeric;
    v_fs_left := case when (v_spin->>'scatters')::int >= 3 then 15 else 0 end;
  end if;

  -- free spins pay at the base rate; the whole bonus is tripled at the end
  while v_fs_left > 0 and v_played < 180 loop
    v_fs_left := v_fs_left - 1;
    v_played := v_played + 1;
    v_spin := public.tcg_tome_spin();
    v_spin_win := (v_spin->>'win')::numeric;
    v_fs_win := v_fs_win + v_spin_win;
    v_fs := v_fs || jsonb_build_array(jsonb_build_object('grid', v_spin->'grid',
      'win', round(v_spin_win, 3), 'scatters', v_spin->'scatters'));
    if (v_spin->>'scatters')::int >= 3 then
      v_fs_left := least(180 - v_played, v_fs_left + 15);
    end if;
  end loop;

  -- the x3 lands on the free-spin total, not on each spin
  v_mult := round(least(10000, v_base + v_fs_win * 3), 2);
  v_payout := floor(p_points * v_mult);

  if v_payout > 0 then
    perform public.tcg_payout_points(v_uid, v_payout, 'tome', p_idem, 'tome x' || round(v_mult, 2));
  end if;

  v_detail := jsonb_build_object('ok', true, 'game', 'tome', 'won', v_payout > v_cost,
    'stake_value', p_points, 'cost', v_cost, 'bought', v_buy,
    'base', v_spin, 'base_win', round(v_base, 2),
    'free_spins', v_played, 'free_win', round(v_fs_win * 3, 2), 'free', v_fs,
    'multiplier', round(v_mult, 2), 'payout_points', v_payout);
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, stake_value, points_in,
    cards_in, payout_points, payout_value, won, detail)
  values (v_uid, 'tome', p_idem, v_cost, v_cost, 0, v_payout, v_payout, v_payout > v_cost, v_detail)
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail || jsonb_build_object('balance',
    (select balance_points from public.tcg_wallets where user_id = v_uid));
end $tome$;
-- ---------------------------------------------------------------------------
-- 17. Grants: clients call the entry points only; helpers stay internal.
-- ---------------------------------------------------------------------------
revoke all on function public.tcg_rand_unit() from public, anon, authenticated;
revoke all on function public.tcg_pick_weighted(integer[]) from public, anon, authenticated;
revoke all on function public.tcg_dragontower_multiplier(text, integer) from public, anon, authenticated;
revoke all on function public.tcg_dragontower_safe(text) from public, anon, authenticated;
revoke all on function public.tcg_dragontower_cols(text) from public, anon, authenticated;
revoke all on function public.tcg_moles_multiplier(integer, integer) from public, anon, authenticated;
revoke all on function public.tcg_snakes_multiplier(text, integer) from public, anon, authenticated;
revoke all on function public.tcg_snakes_count(text) from public, anon, authenticated;
revoke all on function public.tcg_bars_multiplier(text, integer, integer) from public, anon, authenticated;
revoke all on function public.tcg_packs_draw_card() from public, anon, authenticated;
revoke all on function public.tcg_tome_spin() from public, anon, authenticated;
revoke all on function public.tcg_tome_lines() from public, anon, authenticated;
revoke all on function public.tcg_tome_paytable() from public, anon, authenticated;

grant execute on function public.tcg_drill_play(bigint, numeric, integer, text, boolean) to authenticated;
grant execute on function public.tcg_slide_play(bigint, numeric, text, boolean) to authenticated;
grant execute on function public.tcg_darts_play(bigint, text, text, boolean) to authenticated;
grant execute on function public.tcg_packs_open(bigint, text, boolean) to authenticated;
-- the 13-game expansion's single-shot rps_play(bigint,text,text,boolean) was
-- supposed to be dropped in 20261205000200 but survived on some databases; it
-- paid 93.3% under the same game name as the chain game, so drop it here.
drop function if exists public.tcg_rps_play(bigint, text, text, boolean);

-- bar_faces is the hidden layout for the live round: players may read the round
-- row but never the faces before the picks are in.
revoke select (bar_faces) on public.tcg_bars_rounds from authenticated, anon;

grant execute on function public.tcg_rps_start(bigint, text, boolean) to authenticated;
grant execute on function public.tcg_rps_play(uuid, text) to authenticated;
grant execute on function public.tcg_rps_cashout(uuid) to authenticated;
grant execute on function public.tcg_moles_start(bigint, integer, text, boolean) to authenticated;
grant execute on function public.tcg_moles_pick(uuid, integer) to authenticated;
grant execute on function public.tcg_moles_cashout(uuid) to authenticated;
grant execute on function public.tcg_dragontower_start(bigint, text, text, boolean) to authenticated;
grant execute on function public.tcg_dragontower_pick(uuid, integer) to authenticated;
grant execute on function public.tcg_dragontower_cashout(uuid) to authenticated;
grant execute on function public.tcg_snakes_start(bigint, text, text, boolean) to authenticated;
grant execute on function public.tcg_snakes_roll(uuid) to authenticated;
grant execute on function public.tcg_snakes_cashout(uuid) to authenticated;
grant execute on function public.tcg_bars_start(bigint, text, integer, text, boolean) to authenticated;
grant execute on function public.tcg_bars_pick(uuid, integer) to authenticated;
grant execute on function public.tcg_tome_play(bigint, boolean, text, boolean) to authenticated;
