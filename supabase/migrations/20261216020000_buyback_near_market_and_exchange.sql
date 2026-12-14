-- Round 55 (item 2), and the second half of item 1.
--
-- Pricing a pack off market EV only works if selling the cards back is not a punishment. With the
-- old ladder (common 40% … secret 80% of market) a pack that now costs market/0.85 would return
-- about 42% in points, so the shop would be honest and unplayable at the same time. The buyback
-- ladder moves to 80–92% of market: we are a market maker that buys cards back near the market
-- price, and the house keeps its 15% on the shelf price instead of taking a second cut on the way
-- out. Cash RTP per tier now lands at 68–78%, in the same band the shop published before.
--
-- tcg_points_to_cards was the other half of the leak: it handed out a card whose *buyback* matched
-- the points spent, so 1,000 points bought a card worth 1,250–2,500 THB on the open market — a
-- guaranteed double on every swap, and it was callable by any signed-in user through the anon key
-- because the front end never used it (no menu, no button, just an open RPC). It now buys at market
-- with the same margin as the shop, and only the service role may call it.

update public.tcg_rarity_tiers set buyback_pct = case code
  when 'common' then 80
  when 'uncommon' then 82
  when 'rare' then 85
  when 'ultra' then 88
  when 'illustration' then 90
  when 'secret' then 92
  else buyback_pct end
where code in ('common','uncommon','rare','ultra','illustration','secret');

create or replace function public.tcg_refresh_buyback_points()
returns int
language sql
security definer
set search_path to 'public','pg_temp'
as $$
  with u as (
    update public.tcg_cards c
       set buyback_points = greatest(1, round(c.market_price_thb * rt.buyback_pct / 100.0))::integer
      from public.tcg_rarity_tiers rt
     where rt.code = c.rarity_tier
       and not coalesce(c.buyback_override, false)
       and c.market_price_thb is not null
       and c.market_price_thb > 0
       and c.buyback_points is distinct from
           greatest(1, round(c.market_price_thb * rt.buyback_pct / 100.0))::integer
    returning 1
  ) select count(*)::int from u;
$$;

revoke all on function public.tcg_refresh_buyback_points() from public, anon, authenticated;
grant execute on function public.tcg_refresh_buyback_points() to service_role;

create or replace function public.tcg_points_to_cards(
  p_points bigint,
  p_idem text,
  p_min_tier text default null,
  p_margin numeric default 0.15
)
returns jsonb
language plpgsql
security definer
set search_path to 'public','pg_temp'
as $$
declare
  v_uid uuid; v_cfg jsonb; v_fee numeric; v_net bigint;
  v_lo numeric; v_hi numeric; v_card public.tcg_cards; v_cached jsonb; v_granted jsonb; v_round jsonb;
begin
  v_uid := public.tcg_game_guard('exchange', 'exchange_enabled');
  if p_idem is null or char_length(p_idem) < 8 then raise exception 'IDEMPOTENCY_REQUIRED' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':exchange:' || p_idem, 0));
  select r.detail into v_cached from public.tcg_game_rounds r
    where r.user_id = v_uid and r.game = 'exchange' and r.idempotency_key = p_idem;
  if v_cached is not null then return v_cached; end if;
  v_cfg := public.tcg_stake_config();
  if p_points is null or p_points < (v_cfg->>'min_points')::bigint then
    raise exception 'POINTS_BELOW_MIN' using errcode = '22023';
  end if;
  if p_points > (v_cfg->>'max_value')::bigint then raise exception 'STAKE_ABOVE_MAX' using errcode = '22023'; end if;
  v_fee := (v_cfg->>'exchange_to_card_fee')::numeric;
  v_net := floor(p_points * (100 - v_fee) / 100);
  if v_net < 1 then raise exception 'STAKE_TOO_SMALL' using errcode = '22023'; end if;

  -- One point is one baht and the card we hand over is priced at market, so the card has to be
  -- worth at most what the player paid, less the house's margin. Never more.
  v_hi := v_net * (1 - p_margin);
  v_lo := greatest(1, v_hi * 0.55);

  select c.* into v_card
    from public.tcg_cards c
   where c.market_price_thb between v_lo and v_hi
     and not c.quarantined
     and c.is_physical
     and (p_min_tier is null or c.rarity_tier = p_min_tier)
   order by abs(c.market_price_thb - v_hi) + random() * (v_hi - v_lo) * 0.35
   limit 1;
  if not found then raise exception 'NO_CARDS_IN_RANGE' using errcode = '22023'; end if;

  perform public.tcg_stake_take(v_uid, '{}', p_points, 'exchange', p_idem);
  v_granted := public.tcg_grant_card(v_uid, v_card.id);
  v_round := jsonb_build_object(
    'ok', true, 'game', 'exchange', 'spent_points', p_points, 'fee_percent', v_fee,
    'net_value', v_net, 'card', v_granted,
    'balance', (select balance_points from public.tcg_wallets where user_id = v_uid));
  insert into public.tcg_game_rounds (user_id, game, idempotency_key, points_in, payout_value, won, detail)
  values (v_uid, 'exchange', p_idem, p_points, v_card.market_price_thb::bigint, true, v_round);
  return v_round;
end;
$$;

-- The console never had a button for this and does not need one: shut the door.
revoke all on function public.tcg_points_to_cards(bigint, text, text) from public, anon, authenticated;
revoke all on function public.tcg_points_to_cards(bigint, text, text, numeric) from public, anon, authenticated;
grant execute on function public.tcg_points_to_cards(bigint, text, text, numeric) to service_role;
