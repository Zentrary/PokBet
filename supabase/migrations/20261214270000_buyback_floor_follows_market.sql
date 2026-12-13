-- Buyback is a floor, not a frozen number.
--
-- Snapshots were taken from whatever the card's buyback was at pull time. Under seed pricing
-- that produced absurd results: a Mew now worth ฿92,239 was snapped at 20 points, so a player
-- holding it could sell back for 20 while the card it represents is worth six figures.
--
-- The policy is now: the snapshot is a floor taken at pull time, and if the market price of
-- the card rises, the floor is raised to the published tier percentage (never lowered). So a
-- player never gets less than what they were promised, and never less than the shop's own
-- published rate for that card today.
--
-- tcg_refresh_buyback_floors() does the raising (in-vault items with a live price only) and is
-- called by tcg_daily_fit() after the nightly fit.
--
-- Data repair applied once: 2 items were below the floor and were raised (20 -> 73,792 and
-- 20 -> 1,459); nothing was ever lowered.

create or replace function public.tcg_refresh_buyback_floors()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare v_raised int := 0;
begin
  with fix as (
    update public.tcg_vault_items vi
       set buyback_points_snapshot = round(c.market_price_thb * rt.buyback_pct / 100.0)::int
      from public.tcg_cards c, public.tcg_rarity_tiers rt
     where c.id = vi.card_id and rt.code = c.rarity_tier
       and vi.status = 'in_vault'
       and c.price_source like 'tcgdex market%'
       and c.market_price_thb > 0
       and round(c.market_price_thb * rt.buyback_pct / 100.0) > vi.buyback_points_snapshot
    returning 1
  ) select count(*) into v_raised from fix;
  return jsonb_build_object('raised', v_raised);
end;
$$;

create or replace function public.tcg_daily_fit()
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare f jsonb; c jsonb; b jsonb;
begin
  f := public.tcg_fit_pack_sizes(0.79, 6000, 3, 10);
  c := public.tcg_refresh_chase(3);
  b := public.tcg_refresh_buyback_floors();
  return jsonb_build_object('fit', f, 'chase', c, 'buyback_floors', b);
end;
$$;
