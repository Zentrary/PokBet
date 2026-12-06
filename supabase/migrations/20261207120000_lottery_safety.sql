-- Preserve existing draw times, serialize result generation, and contain cron errors.
create or replace function public.tcg_lottery_ensure_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_row public.tcg_lottery_draws;
  v_draws_at timestamptz;
begin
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

create or replace function public.tcg_lottery_trigger_draw(p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_row public.tcg_lottery_draws; v_digits text[] := array[]::text[]; i integer;
begin
  if p_key is null or p_key !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}-d[0-9]{1,2}$' then
    raise exception 'INVALID_DRAW_KEY' using errcode = '22023';
  end if;
  perform public.tcg_lottery_ensure_draw(p_key);
  select * into v_row from public.tcg_lottery_draws where key = p_key for update;
  if v_row.status = 'drawn' then
    perform public.tcg_lottery_settle_draw(p_key);
    return to_jsonb(v_row);
  end if;
  if now() < v_row.draws_at then raise exception 'DRAW_NOT_DUE' using errcode = '22023'; end if;
  for i in 1..6 loop v_digits := v_digits || (public.tcg_rand_int(10) - 1)::text; end loop;
  update public.tcg_lottery_draws set numbers = v_digits, status = 'drawn', updated_at = now()
    where key = p_key returning * into v_row;
  perform public.tcg_lottery_settle_draw(p_key);
  return to_jsonb(v_row);
end $$;

create or replace function public.tcg_lottery_run_due()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_key text; v_out jsonb := '[]'::jsonb; v_res jsonb;
begin
  for v_key in select key from public.tcg_lottery_draws where draws_at <= now() and status <> 'drawn' order by draws_at loop
    begin
      perform public.tcg_lottery_trigger_draw(v_key);
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', true, 'draw_key', v_key));
    exception when others then
      raise warning 'lottery draw % failed: %', v_key, sqlerrm;
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', false, 'draw_key', v_key, 'error', sqlerrm));
    end;
  end loop;
  for v_key in select distinct t.draw_key from public.tcg_lottery_tickets t join public.tcg_lottery_draws d on d.key = t.draw_key where t.status = 'active' and d.status = 'drawn' loop
    begin
      v_res := public.tcg_lottery_settle_draw(v_key);
      v_out := v_out || jsonb_build_array(v_res);
    exception when others then
      raise warning 'lottery settlement % failed: %', v_key, sqlerrm;
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', false, 'draw_key', v_key, 'error', sqlerrm));
    end;
  end loop;
  return v_out;
end $$;
