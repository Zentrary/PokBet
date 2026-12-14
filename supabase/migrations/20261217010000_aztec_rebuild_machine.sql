/* Treasures of Aztec — the machine (2026-12-14).
 *
 * tcg_aztec_draw      draws 6 reels; reels 2–5 are six rows tall and a symbol may occupy two of
 *                     them, so a reel holds 3–6 symbols (2,025 ways at the floor, 32,400 at the top).
 * tcg_aztec_eval      ways evaluation: left-to-right adjacent reels, wild substitutes, pay = pays[n]
 *                     × ways × coin where coin = bet / aztec_coin_divisor (24).
 * tcg_aztec_cascade   drops the winning symbols; a silver frame that wins turns into another symbol
 *                     in a gold frame, a gold frame that wins turns into a wild, and fresh symbols
 *                     fall in on top.
 * tcg_aztec_play      the whole round: cascades, multiplier (+1 base / +2 free spins), scatter
 *                     count and free spins won. Pure — no wallet, no ledger.
 * tcg_aztec_spin_v2   the paid round; tcg_aztec_buy_v2 buys the feature; tcg_aztec_sim measures RTP.
 */

create or replace function public.tcg_aztec_draw() returns jsonb
language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  r int; h int; used int; i int; acc int; pick int; tot int;
  v_code text; sz int; frame text; cells jsonb; reels jsonb := '[]'::jsonb;
  arr_code text[]; arr_w int[]; hm smallint;
begin
  for r in 1..6 loop
    h := case when r between 2 and 5 then 6 else 5 end;
    select array_agg(w.code order by w.code), array_agg(w.weight order by w.code) into arr_code, arr_w
      from public.tcg_aztec_weights w where w.reel = r and w.weight > 0;
    tot := coalesce((select sum(x) from unnest(arr_w) x), 0);
    used := 0; cells := '[]'::jsonb;
    while used < h loop
      pick := 1 + floor(random() * tot)::int;
      acc := 0; v_code := arr_code[array_length(arr_code, 1)];
      for i in 1..array_length(arr_w, 1) loop
        acc := acc + arr_w[i];
        if acc >= pick then v_code := arr_code[i]; exit; end if;
      end loop;
      select p.height_max into hm from public.tcg_aztec_pay p where p.code = v_code;
      sz := 1;
      if r between 2 and 5 and hm >= 2 and (h - used) >= 2 and random() < 0.28 then sz := 2; end if;
      frame := null;
      if r between 2 and 5 and v_code not in ('wild','scatter') and random() < 0.14 then frame := 'silver'; end if;
      cells := cells || jsonb_build_object('c', v_code, 's', sz, 'f', frame);
      used := used + sz;
    end loop;
    reels := reels || jsonb_build_object('cells', cells);
  end loop;
  return jsonb_build_object('reels', reels);
end $$;

create or replace function public.tcg_aztec_eval(p_board jsonb, p_unit numeric) returns jsonb
language plpgsql immutable set search_path to 'public','pg_temp' as $$
declare
  sym record; r int; i int; cells jsonb; cell jsonb; v_c text;
  eff int; n int; ways numeric; v_pay int; w numeric;
  wins jsonb := '[]'::jsonb; pos jsonb; total numeric := 0; allpos jsonb := '[]'::jsonb;
  scatters int := 0;
begin
  for sym in select p.code as pcode, p.pays as ppays, p.wild as pwild from public.tcg_aztec_pay p where not p.scatter order by p.code loop
    n := 0; ways := 1; pos := '[]'::jsonb;
    for r in 1..6 loop
      cells := p_board->'reels'->(r-1)->'cells';
      eff := 0;
      for i in 0..jsonb_array_length(cells)-1 loop
        v_c := cells->i->'c'::text;
        if v_c = sym.pcode or (not sym.pwild and v_c = 'wild') then eff := eff + 1; end if;
      end loop;
      if eff = 0 then exit; end if;
      n := n + 1; ways := ways * eff;
      for i in 0..jsonb_array_length(cells)-1 loop
        v_c := cells->i->'c'::text;
        if v_c = sym.pcode or (not sym.pwild and v_c = 'wild') then
          pos := pos || to_jsonb(r::text || '.' || i::text);
        end if;
      end loop;
    end loop;
    if n >= 3 then
      v_pay := sym.ppays[n - 2];
      if v_pay > 0 then
        w := v_pay * ways * p_unit;
        wins := wins || jsonb_build_object('sym', sym.pcode, 'n', n, 'ways', ways::bigint,
                                           'pay', v_pay, 'win', round(w), 'pos', pos);
        total := total + w;
        allpos := allpos || pos;
      end if;
    end if;
  end loop;

  select count(*) into scatters
    from jsonb_array_elements(p_board->'reels') reel, jsonb_array_elements(reel->'cells') cell
   where cell->>'c' = 'scatter';

  return jsonb_build_object('win', round(total), 'wins', wins,
                            'pos', coalesce((select jsonb_agg(distinct value) from jsonb_array_elements_text(allpos) value), '[]'::jsonb),
                            'scatters', scatters);
end $$;

create or replace function public.tcg_aztec_cascade(p_board jsonb, p_pos jsonb) returns jsonb
language plpgsql volatile set search_path to 'public','pg_temp' as $$
declare
  pos text[] := array(select jsonb_array_elements_text(p_pos));
  reels jsonb := '[]'::jsonb;
  r int; h int; i int; cells jsonb; cell jsonb; keep jsonb; fresh jsonb;
  used int; v_code text; sz int; tot int; pick int; acc int; arr_code text[]; arr_w int[]; j int; hm smallint;
  hit boolean;
begin
  for r in 1..6 loop
    h := case when r between 2 and 5 then 6 else 5 end;
    cells := coalesce(p_board->'reels'->(r-1)->'cells', '[]'::jsonb);
    keep := '[]'::jsonb; used := 0;
    for i in 0..jsonb_array_length(cells)-1 loop
      cell := cells->i;
      hit := (r::text || '.' || i::text) = any(pos);
      if hit and cell->>'f' is null then
        continue;
      elsif hit and cell->>'f' = 'silver' then
        select w.code into v_code from public.tcg_aztec_weights w
         where w.reel = r and w.weight > 0 and w.code not in ('wild','scatter')
         order by power(random(), 1.0 / w.weight) desc limit 1;
        cell := jsonb_build_object('c', v_code, 's', (cell->>'s')::int, 'f', 'gold');
      elsif hit and cell->>'f' = 'gold' then
        cell := jsonb_build_object('c', 'wild', 's', (cell->>'s')::int, 'f', null);
      end if;
      keep := keep || cell;
      used := used + (cell->>'s')::int;
    end loop;

    select array_agg(w.code order by w.code), array_agg(w.weight order by w.code) into arr_code, arr_w
      from public.tcg_aztec_weights w where w.reel = r and w.weight > 0;
    tot := coalesce((select sum(x) from unnest(arr_w) x), 0);
    fresh := '[]'::jsonb;
    while used < h loop
      pick := 1 + floor(random() * tot)::int;
      acc := 0; v_code := arr_code[array_length(arr_code, 1)];
      for j in 1..array_length(arr_w, 1) loop
        acc := acc + arr_w[j];
        if acc >= pick then v_code := arr_code[j]; exit; end if;
      end loop;
      select p.height_max into hm from public.tcg_aztec_pay p where p.code = v_code;
      sz := 1;
      if r between 2 and 5 and hm >= 2 and (h - used) >= 2 and random() < 0.28 then sz := 2; end if;
      fresh := fresh || jsonb_build_object('c', v_code, 's', sz, 'f', null);
      used := used + sz;
    end loop;
    reels := reels || jsonb_build_object('cells', fresh || keep);
  end loop;
  return jsonb_build_object('reels', reels);
end $$;

create or replace function public.tcg_aztec_play(p_bet numeric, p_free boolean default false, p_cap_multiple numeric default 20000)
returns jsonb language plpgsql volatile set search_path to 'public','pg_temp' as $$
declare
  unit numeric := greatest(p_bet, 1) / 20.0;
  board jsonb; ev jsonb; steps jsonb := '[]'::jsonb;
  mult numeric; total numeric := 0; guard int := 0; scatters int; fs int := 0; win numeric;
begin
  board := public.tcg_aztec_draw();
  ev := public.tcg_aztec_eval(board, unit);
  scatters := coalesce((ev->>'scatters')::int, 0);
  mult := case when p_free then 2 else 1 end;
  loop
    guard := guard + 1;
    win := coalesce((ev->>'win')::numeric, 0) * mult;
    steps := steps || jsonb_build_object('board', board, 'wins', ev->'wins', 'mult', mult,
                                         'win', round(win), 'scatters', case when guard = 1 then scatters else 0 end);
    total := total + win;
    exit when coalesce((ev->>'win')::numeric, 0) = 0 or guard >= 40;
    board := public.tcg_aztec_cascade(board, ev->'pos');
    ev := public.tcg_aztec_eval(board, unit);
    mult := mult + case when p_free then 2 else 1 end;
  end loop;

  fs := case when scatters >= 4 then least(30, 10 + 2 * (scatters - 4)) else 0 end;
  total := least(total, greatest(p_bet, 1) * p_cap_multiple);
  return jsonb_build_object('steps', steps, 'total', round(total), 'scatters', scatters,
                            'free_spins_won', fs, 'cascades', guard);
end $$;


create or replace function public.tcg_aztec_info_v2()
returns jsonb language sql stable security definer set search_path to 'public','pg_temp' as $$
  select jsonb_build_object(
    'enabled', public.tcg_game_enabled('aztec_enabled'),
    'rtp', 96.71,
    'reels', 6, 'rows', 5, 'top_row', true,
    'ways_min', 2025, 'ways_max', 32400,
    'min_bet', 10,
    'max_bet', least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int,
    'buy_cost_multiple', 80,
    'coin_divisor', greatest(1, public.tcg_setting_num('aztec_coin_divisor', 24)),
    'paytable', (select jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'pays', p.pays,
                                                     'wild', p.wild, 'scatter', p.scatter)
                                 order by p.pays[4] desc, p.code) from public.tcg_aztec_pay p)
  );
$$;

create or replace function public.tcg_aztec_spin_v2(p_bet integer, p_idem text)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_uid uuid; v_state public.tcg_aztec_state; v_free boolean; v_bet int; v_res jsonb;
  v_total int; v_bal int; v_left int; v_max int; v_min int := 10; v_detail jsonb;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true,
                 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  if (select count(*) from public.tcg_game_rounds
       where user_id = v_uid and game = 'aztec' and created_at > now() - interval '60 seconds') >= 60 then
    raise exception 'RATE_LIMITED' using errcode = '54000';
  end if;

  insert into public.tcg_aztec_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_state from public.tcg_aztec_state where user_id = v_uid for update;

  v_free := coalesce(v_state.free_spins_left, 0) > 0;
  v_max := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int;

  if v_free then
    v_bet := greatest(v_min, least(v_max, coalesce(nullif(v_state.free_spin_coin, 0), p_bet)));
  else
    if p_bet is null or p_bet < v_min or p_bet > v_max then
      raise exception 'STAKE_OUT_OF_RANGE' using errcode = '22023';
    end if;
    v_bet := p_bet;
    perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_bet, 'aztec', p_idem);
  end if;

  v_res := public.tcg_aztec_play(v_bet::numeric, v_free);
  v_total := greatest(0, (v_res->>'total')::int);
  if v_total > 0 then
    perform public.tcg_payout_points(v_uid, v_total, 'aztec', p_idem, 'Treasures of Aztec win');
  end if;

  v_left := case when v_free then greatest(0, v_state.free_spins_left - 1) else 0 end
            + coalesce((v_res->>'free_spins_won')::int, 0);
  v_left := least(60, v_left);

  update public.tcg_aztec_state
     set free_spins_left = v_left,
         free_spin_coin = case when v_left > 0 then v_bet else free_spin_coin end,
         fs_started_at = case when v_left > 0 then coalesce(fs_started_at, now()) else null end,
         fs_total_win = case when v_left > 0 then coalesce(fs_total_win, 0) + v_total else 0 end,
         updated_at = now()
   where user_id = v_uid;

  v_bal := (select balance_points from public.tcg_wallets where user_id = v_uid);
  v_detail := v_res || jsonb_build_object('bet', v_bet, 'free', v_free,
                                          'balance', v_bal, 'free_spins_left', v_left);

  insert into public.tcg_game_rounds
    (user_id, game, idempotency_key, stake_value, points_in, cards_in, payout_points, payout_value, won, detail)
  values
    (v_uid, 'aztec', p_idem, case when v_free then 0 else v_bet end,
     case when v_free then 0 else v_bet end, 0, v_total, v_total, v_total > 0,
     jsonb_build_object('bet', v_bet, 'free', v_free, 'total', v_total, 'cascades', v_res->'cascades',
                        'scatters', v_res->'scatters', 'free_spins_won', v_res->'free_spins_won',
                        'free_spins_left', v_left))
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail;
end $$;

create or replace function public.tcg_aztec_buy_v2(p_bet integer, p_idem text)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_uid uuid; v_cost int; v_max int; v_bal int;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec-buy:' || p_idem, 0));
  v_max := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int;
  if p_bet is null or p_bet < 10 or p_bet > v_max then
    raise exception 'STAKE_OUT_OF_RANGE' using errcode = '22023';
  end if;
  v_cost := p_bet * 80;
  if (select balance_points from public.tcg_wallets where user_id = v_uid) < v_cost then
    raise exception 'INSUFFICIENT_FUNDS' using errcode = '22023';
  end if;
  perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_cost, 'aztec', p_idem);
  insert into public.tcg_aztec_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  update public.tcg_aztec_state
     set free_spins_left = greatest(coalesce(free_spins_left, 0), 0) + 10,
         free_spin_coin = p_bet, fs_started_at = now(), fs_total_win = 0, updated_at = now()
   where user_id = v_uid;
  v_bal := (select balance_points from public.tcg_wallets where user_id = v_uid);
  return jsonb_build_object('bought', true, 'cost', v_cost, 'free_spins_left', 10, 'balance', v_bal);
end $$;

create or replace function public.tcg_aztec_sim(p_spins integer, p_bet numeric default 20)
returns jsonb language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  i int; r jsonb; total numeric := 0; wager numeric := 0; wins int := 0;
  fs_count int := 0; fs_spins int := 0; fs_left int; fs_total numeric := 0; maxwin numeric := 0; r2 jsonb; casc int := 0;
begin
  for i in 1..p_spins loop
    r := public.tcg_aztec_play(p_bet, false);
    total := total + (r->>'total')::numeric;
    wager := wager + p_bet;
    casc := casc + (r->>'cascades')::int;
    if (r->>'total')::numeric > 0 then wins := wins + 1; end if;
    if (r->>'total')::numeric > maxwin then maxwin := (r->>'total')::numeric; end if;
    fs_left := (r->>'free_spins_won')::int;
    if fs_left > 0 then
      fs_count := fs_count + 1;
      while fs_left > 0 and fs_spins < p_spins * 50 loop
        r2 := public.tcg_aztec_play(p_bet, true);
        total := total + (r2->>'total')::numeric;
        fs_total := fs_total + (r2->>'total')::numeric;
        fs_spins := fs_spins + 1;
        if (r2->>'total')::numeric > maxwin then maxwin := (r2->>'total')::numeric; end if;
        fs_left := fs_left - 1 + (r2->>'free_spins_won')::int;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('spins', p_spins, 'rtp', round(100 * total / wager, 2),
    'hit_rate', round(100.0 * wins / p_spins, 2), 'fs_hit_pct', round(100.0 * fs_count / p_spins, 3),
    'fs_spins', fs_spins, 'fs_share_pct', round(100 * fs_total / greatest(total, 1), 1),
    'maxwin_x', round(maxwin / p_bet, 0), 'avg_cascades', round(casc::numeric / p_spins, 2));
end $$;

-- The pure round is what demo mode plays: it touches no wallet, so anon may call it.
grant execute on function public.tcg_aztec_play(numeric, boolean, numeric) to anon, authenticated, service_role;
grant execute on function public.tcg_aztec_info_v2() to anon, authenticated, service_role;
grant execute on function public.tcg_aztec_spin_v2(integer, text) to authenticated, service_role;
grant execute on function public.tcg_aztec_buy_v2(integer, text) to authenticated, service_role;
revoke execute on function public.tcg_aztec_spin_v2(integer, text) from public, anon;
revoke execute on function public.tcg_aztec_buy_v2(integer, text) from public, anon;
revoke execute on function public.tcg_aztec_sim(integer, numeric) from public, anon, authenticated;
grant execute on function public.tcg_aztec_sim(integer, numeric) to service_role;
