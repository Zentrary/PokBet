-- A chase card must be a card you can actually pull.
--
-- 21 rows were flagged is_chase but absent from their pack's pool: 13 had no artwork (the
-- pool builder drops dead-art cards) and 8 were above the price cap the sizing pass enforces.
-- The pack page lists chase cards by set, so those were advertised but impossible.
--
-- tcg_refresh_chase now picks the top-priced cards per set among *pullable* cards only:
-- in an active pack's pool, not excluded, with an image, and with a real market price.
--
-- The nightly fit recomputes chase mid-run (before it drops unaffordable cards), so
-- tcg_daily_fit() wraps the fit and refreshes chase afterwards; cron job 6 now calls it.

create or replace function public.tcg_refresh_chase(p_per_set int default 3)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_mark int := 0; v_clear int := 0;
begin
  create temp table if not exists _chase_top (id text primary key, set_id text) on commit drop;
  truncate _chase_top;
  insert into _chase_top (id, set_id)
  with pullable as (
    select distinct c.id, c.set_id, c.market_price_thb
      from public.tcg_cards c
      join public.tcg_pack_pool pp on pp.card_id = c.id and not pp.is_excluded
      join public.tcg_packs k on k.id = pp.pack_id and k.status = 'active'
     where c.price_source like 'tcgdex market%'
       and c.market_price_thb is not null
       and coalesce(c.image_status,'ok') = 'ok'
       and coalesce(c.image_small,'') <> ''
  ), priced_sets as (
    select set_id from pullable group by set_id having count(*) >= p_per_set
  ), ranked as (
    select p.id, p.set_id, row_number() over (partition by p.set_id order by p.market_price_thb desc nulls last, p.id) rn
      from pullable p join priced_sets s on s.set_id = p.set_id
  )
  select id, set_id from ranked where rn <= p_per_set;

  with upd as (
    update public.tcg_cards c set is_chase = true
      from _chase_top t
     where c.id = t.id and coalesce(c.is_chase, false) = false
    returning 1
  ) select count(*) into v_mark from upd;

  with upd as (
    update public.tcg_cards c set is_chase = false
     where coalesce(c.is_chase, false) = true
       and not exists (select 1 from _chase_top t where t.id = c.id)
    returning 1
  ) select count(*) into v_clear from upd;

  return jsonb_build_object('marked', v_mark, 'cleared', v_clear);
end;
$$;

create or replace function public.tcg_daily_fit()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare f jsonb; c jsonb;
begin
  f := public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);
  c := public.tcg_refresh_chase(3);
  return jsonb_build_object('fit', f, 'chase', c);
end;
$$;

select cron.alter_job(6, command := 'select public.tcg_daily_fit();');
