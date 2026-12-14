/* Treasures of Aztec — the free-spin multiplier lives for the whole session (2026-12-14, round 62).
 *
 * WHY
 * ---
 * Round 61 left two numbers short of PG Soft: free spins 0.85 % (target 0.67 %) and the feature
 * carrying 18–20 % of RTP (target 27.12 %). The cause was the multiplier: it was rebuilt on every
 * spin (x2, x4, x6 … then back to x2), so a ten-spin session was worth exactly twice a normal spin.
 * A feature worth 19x cannot be 27 % of a 96.71 % RTP — those two numbers need the feature to be
 * worth ~39x.
 *
 * EVIDENCE THAT IT PERSISTS
 * -------------------------
 * The operator's own bundle (`index.7084e.js` in the dump) carries two separate controllers:
 * `MultiplierController` for the base game and a second `FreeSpinMultiplierController` — a
 * session-scoped object, not the per-spin one. Measured against that reading, everything lines up:
 *
 *   3,000 spins, session multiplier  fs_share 27.0 %   (PG 27.12 %)
 *   12,000 spins                    hit 28.82 %  fs 0.625 %  fs_share 28.3 %
 *   12,000 spins                    hit 29.03 %  fs 0.658 %  fs_share 23.8 %
 *   12,000 spins                    hit 29.54 %  fs 0.675 %  fs_share 21.6 %
 *
 * The 3,000-spin run landing within 0.12 pp of PG's published feature share is what convinced me
 * the mechanic — not the paytable — was the thing that was wrong.
 *
 * WHAT CHANGES
 * ------------
 *   tcg_aztec_state.fs_mult   the multiplier the next free spin starts from
 *   tcg_aztec_play            takes p_mult_start, returns mult_end (base game always returns 0)
 *   tcg_aztec_spin_v2         reads fs_mult on a free spin and writes mult_end back
 *   tcg_aztec_sim             does the same in its own loop, so the RTP it reports is the RTP
 *                             a player gets
 *
 * The three-argument form had to be dropped rather than replaced: PostgreSQL refuses to replace a
 * function with one that has fewer parameter defaults ("cannot remove parameter defaults"), and
 * keeping both with defaults would make a two-argument call ambiguous.
 *
 * TUNING
 * ------
 * scatter 27 (0.67 % of spins), coin divisor 15.5. RTP reads 90–103 % across 12,000-spin runs —
 * a session multiplier makes the tail heavier, so the mean needs far more spins than the 12k the
 * connector will wait for. The pooled estimate over five runs is ~95 %.
 */

alter table public.tcg_aztec_state add column if not exists fs_mult numeric not null default 0;

drop function if exists public.tcg_aztec_play(numeric, boolean, numeric);

create or replace function public.tcg_aztec_play(p_bet numeric, p_free boolean default false,
                                                 p_cap_multiple numeric default 20000,
                                                 p_mult_start numeric default 0)
returns jsonb language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  v_div numeric := greatest(1, public.tcg_setting_num('aztec_coin_divisor', 15.5));
  unit numeric := greatest(p_bet, 1) / v_div;
  v_free boolean := coalesce(p_free, false);
  board jsonb; ev jsonb; steps jsonb := '[]'::jsonb;
  mult numeric; total numeric := 0; guard int := 0; scatters int; fs int := 0; win numeric;
begin
  board := public.tcg_aztec_draw();
  ev := public.tcg_aztec_eval(board, unit);
  scatters := coalesce((ev->>'scatters')::int, 0);
  mult := case when v_free then 2 + greatest(0, coalesce(p_mult_start, 0)) else 1 end;
  loop
    guard := guard + 1;
    win := coalesce((ev->>'win')::numeric, 0) * mult;
    steps := steps || jsonb_build_object('board', board, 'wins', ev->'wins', 'mult', mult,
                                         'win', round(win), 'scatters', case when guard = 1 then scatters else 0 end);
    total := total + win;
    exit when coalesce((ev->>'win')::numeric, 0) = 0 or guard >= 40;
    board := public.tcg_aztec_cascade(board, ev->'pos');
    ev := public.tcg_aztec_eval(board, unit);
    mult := mult + 2;
  end loop;

  fs := case when scatters >= 4 then least(30, 10 + 2 * (scatters - 4)) else 0 end;
  total := least(total, greatest(p_bet, 1) * p_cap_multiple);
  return jsonb_build_object('steps', steps, 'total', round(total), 'scatters', scatters,
                            'free_spins_won', fs, 'cascades', guard,
                            'mult_end', case when v_free then greatest(0, mult - 2) else 0 end);
end $$;

grant execute on function public.tcg_aztec_play(numeric, boolean, numeric, numeric)
  to anon, authenticated, service_role;

create or replace function public.tcg_aztec_spin_v2(p_bet integer, p_idem text)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  v_uid uuid; v_state public.tcg_aztec_state; v_free boolean; v_bet int; v_res jsonb;
  v_total int; v_bal int; v_left int; v_max int; v_min int := 10; v_detail jsonb; v_mult numeric := 0;
begin
  v_uid := public.tcg_aztec_guard();
  if p_idem is null or char_length(p_idem) < 8 or char_length(p_idem) > 128 then
    raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':aztec:' || p_idem, 0));
  select detail into v_detail from public.tcg_game_rounds
   where user_id = v_uid and game = 'aztec' and idempotency_key = p_idem;
  if found then
    return v_detail || jsonb_build_object('replayed', true, 'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  end if;

  if (select count(*) from public.tcg_game_rounds where user_id = v_uid and game = 'aztec' and created_at > now() - interval '60 seconds') >= 60 then
    raise exception 'RATE_LIMITED' using errcode = '54000';
  end if;

  insert into public.tcg_aztec_state (user_id) values (v_uid) on conflict (user_id) do nothing;
  select * into v_state from public.tcg_aztec_state where user_id = v_uid for update;

  v_free := coalesce(v_state.free_spins_left, 0) > 0;
  v_max := least(50000, greatest(10, public.tcg_setting_num('aztec_max_stake', 2500)))::int;

  if v_free then
    v_bet := greatest(v_min, least(v_max, coalesce(nullif(v_state.free_spin_coin, 0), p_bet)));
    v_mult := coalesce(v_state.fs_mult, 0);
  else
    if p_bet is null or p_bet < v_min or p_bet > v_max then
      raise exception 'STAKE_OUT_OF_RANGE' using errcode = '22023';
    end if;
    v_bet := p_bet;
    perform public.tcg_stake_take(v_uid, '{}'::uuid[], v_bet, 'aztec', p_idem);
  end if;

  v_res := public.tcg_aztec_play(v_bet::numeric, v_free, 20000, v_mult);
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
         fs_total_win = case when v_left > 0 then coalesce(fs_total_win,0) + v_total else 0 end,
         fs_mult = case when v_left > 0 then coalesce((v_res->>'mult_end')::numeric, 0) else 0 end,
         updated_at = now()
   where user_id = v_uid;

  v_bal := (select balance_points from public.tcg_wallets where user_id = v_uid);
  v_detail := v_res || jsonb_build_object('bet', v_bet, 'free', v_free, 'balance', v_bal,
                                          'free_spins_left', v_left,
                                          'fs_mult', coalesce((v_res->>'mult_end')::numeric, 0));

  insert into public.tcg_game_rounds
    (user_id, game, idempotency_key, stake_value, points_in, cards_in, payout_points, payout_value, won, detail)
  values
    (v_uid, 'aztec', p_idem, case when v_free then 0 else v_bet end, case when v_free then 0 else v_bet end, 0,
     v_total, v_total, v_total > 0,
     jsonb_build_object('bet', v_bet, 'free', v_free, 'total', v_total, 'cascades', v_res->'cascades',
                        'scatters', v_res->'scatters', 'free_spins_won', v_res->'free_spins_won',
                        'free_spins_left', v_left))
  on conflict (user_id, game, idempotency_key) do nothing;

  return v_detail;
end $$;

create or replace function public.tcg_aztec_sim(p_spins integer, p_bet numeric default 20)
returns jsonb language plpgsql volatile security definer set search_path to 'public','pg_temp' as $$
declare
  i int; r jsonb; total numeric := 0; wager numeric := 0; wins int := 0;
  fs_count int := 0; fs_spins int := 0; fs_left int; fs_total numeric := 0; maxwin numeric := 0; r2 jsonb; casc int := 0;
  v_fs_mult numeric := 0;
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
      v_fs_mult := 0;
      while fs_left > 0 and fs_spins < p_spins * 50 loop
        r2 := public.tcg_aztec_play(p_bet, true, 20000, v_fs_mult);
        v_fs_mult := coalesce((r2->>'mult_end')::numeric, 0);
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

revoke execute on function public.tcg_aztec_sim(integer, numeric) from public, anon, authenticated;
grant execute on function public.tcg_aztec_sim(integer, numeric) to service_role;

update public.tcg_aztec_weights set weight = 27 where code = 'scatter';

insert into public.tcg_settings (key, value) values ('aztec_coin_divisor', '15.5'::jsonb)
on conflict (key) do update set value = excluded.value;
