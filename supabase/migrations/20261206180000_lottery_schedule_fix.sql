-- ============================================================================
-- Lottery — schedule fix: make_interval(hours => ...) is not supported; use secs
-- ============================================================================
-- The first lottery_schedule migration applied make_interval(hours => ...)
-- which this PostgreSQL rejects (42883). Re-define the two functions that use
-- it with the `secs` named argument (verified against the live DB).
-- ============================================================================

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

revoke all on function public.tcg_lottery_draw_time(text) from public, anon, authenticated;
revoke all on function public.tcg_lottery_next_key(timestamptz) from public, anon, authenticated;
grant execute on function public.tcg_lottery_next_key(timestamptz) to anon, authenticated;
