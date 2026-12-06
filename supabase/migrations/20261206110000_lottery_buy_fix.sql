-- ============================================================================
-- Lottery buy/load repair — two bugs that broke the production buy flow:
--
-- 1. tcg_lottery_time_str() had no EXECUTE grant to anon/authenticated.
--    tcg_lottery_next_key() is STABLE and NOT security definer, so it runs as
--    the caller and calls tcg_lottery_time_str() — the permission denied error
--    propagates, and every tcg_lottery_next_key call 403s.
--
-- 2. tcg_lottery_ensure_draw() inserted draw_date with
--    `v_draws_at at time zone 'Asia/Bangkok'::date` — the `::date` cast bound to
--    the literal string 'Asia/Bangkok' (not to the timestamp result), so every
--    draw creation failed with 22007 "invalid input syntax for type date" and
--    every tcg_lottery_buy / ensure_draw call 400s.
--
-- Fixes: grant EXECUTE on the helper to the public API roles (the helper is
-- security definer and only reads public draw-time/prize settings, which
-- public_config() already exposes to everyone) and correct the insert cast.
-- ============================================================================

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
    values (p_key, (v_draws_at at time zone 'Asia/Bangkok')::date,
            (case when p_key like '%-noon' then 'noon' else 'midnight' end),
            v_draws_at, 'open')
  on conflict (key) do nothing;

  select * into v_row from public.tcg_lottery_draws d where d.key = p_key;
  return to_jsonb(v_row);
end $function$;

grant execute on function public.tcg_lottery_time_str(text, text) to anon, authenticated;
