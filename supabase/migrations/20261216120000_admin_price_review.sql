-- Quarantine is only useful if a human can see it and undo it: one staff-guarded page showing what
-- is out of the pools, why, what the referee said, and how far the price moved in the last week.

create or replace function public.tcg_admin_quarantine_counts()
returns jsonb
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select coalesce(jsonb_object_agg(reason, n), '{}'::jsonb)
    from (select coalesce(quarantine_reason, 'unknown') as reason, count(*)::int as n
            from public.tcg_cards where quarantined group by 1) x
     where public.tcg_is_staff();
$$;

create or replace function public.tcg_admin_quarantined(p_reason text default null, p_limit integer default 50, p_offset integer default 0)
returns table (card_id text, name text, set_id text, reason text, market_price_thb numeric, buyback_points integer,
               referee_usd numeric, referee_eur numeric, ratio numeric, was_7d numeric, image_small text)
language sql
stable
security definer
set search_path to 'public','pg_temp'
as $$
  select c.id, c.name, c.set_id, coalesce(c.quarantine_reason, 'unknown'),
         c.market_price_thb, c.buyback_points,
         q.usd, q.eur,
         case when q.usd is not null or q.eur is not null
              then round(c.market_price_thb / greatest(1, greatest(coalesce(q.usd * public.tcg_fx_thb('USD', 34.6), 0),
                                                                 coalesce(q.eur * public.tcg_fx_thb('EUR', 38.2), 0))), 2)
              end,
         (select h.market_price_thb from public.tcg_card_price_history h
           where h.card_id = c.id and h.captured_on <= current_date - 7
           order by h.captured_on desc limit 1),
         c.image_small
    from public.tcg_cards c
    left join public.tcg_pnm_quotes q on q.card_id = c.id
   where c.quarantined
     and public.tcg_is_staff()
     and (p_reason is null or coalesce(c.quarantine_reason, 'unknown') = p_reason)
   order by c.market_price_thb desc nulls last
   limit least(200, greatest(1, p_limit)) offset greatest(0, p_offset);
$$;

create or replace function public.tcg_admin_price_release(p_card_id text)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_price numeric;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  select market_price_thb into v_price from public.tcg_cards where id = p_card_id;
  if v_price is null or v_price <= 0 then
    raise exception 'NO_MARKET_PRICE' using errcode = '22023';
  end if;
  update public.tcg_cards
     set quarantined = false, quarantine_reason = null, updated_at = now()
   where id = p_card_id;
  return jsonb_build_object('ok', true, 'card_id', p_card_id);
end; $$;

create or replace function public.tcg_admin_price_set(p_card_id text, p_price_thb numeric, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_pct numeric; v_out jsonb;
begin
  if not public.tcg_is_staff() then raise exception 'FORBIDDEN' using errcode = '42501'; end if;
  if p_price_thb is null or p_price_thb < 1 or p_price_thb > 5000000 then
    raise exception 'INVALID_PRICE' using errcode = '22023';
  end if;
  select coalesce(rt.buyback_pct, 80) into v_pct
    from public.tcg_cards c left join public.tcg_rarity_tiers rt on rt.code = c.rarity_tier
   where c.id = p_card_id;

  update public.tcg_cards
     set market_price_thb = round(p_price_thb, 2),
         buyback_points = greatest(1, round(round(p_price_thb, 2) * v_pct / 100.0))::integer,
         buyback_override = true,
         price_source = 'manual ' || to_char(now(), 'YYYY-MM-DD'),
         quarantined = false,
         quarantine_reason = null,
         updated_at = now()
   where id = p_card_id;

  v_out := jsonb_build_object('ok', true, 'card_id', p_card_id, 'price', p_price_thb, 'note', p_note);
  return v_out;
end; $$;

revoke execute on function public.tcg_admin_quarantine_counts() from public, anon;
revoke execute on function public.tcg_admin_quarantined(text, integer, integer) from public, anon;
revoke execute on function public.tcg_admin_price_release(text) from public, anon;
revoke execute on function public.tcg_admin_price_set(text, numeric, text) from public, anon;
grant execute on function public.tcg_admin_quarantine_counts() to authenticated, service_role;
grant execute on function public.tcg_admin_quarantined(text, integer, integer) to authenticated, service_role;
grant execute on function public.tcg_admin_price_release(text) to authenticated, service_role;
grant execute on function public.tcg_admin_price_set(text, numeric, text) to authenticated, service_role;
