-- The vault leaderboard now ranks by what a collection is worth on the real market.
--
-- vault_value was the sum of buyback snapshots, i.e. the points a player would get if they
-- sold everything back. That number is useful but it is not what the collection is worth:
-- the top collection reads 3,597 points against 83,492 THB of live Cardmarket value.
-- Row order and the value tab now use market_value; vault_value stays as the secondary line.

create or replace function public.tcg_leaderboard(p_limit int default 50)
returns jsonb
language sql
security definer
set search_path to 'public','pg_temp'
as $$
  select jsonb_agg(x order by x.rank) from (
    select row_number() over (order by coalesce(v.market_value,0) desc, coalesce(v.vault_value,0) desc) as rank,
           p.username, p.display_name, p.avatar_url, p.created_at as joined_at,
           coalesce(v.cards,0) as cards,
           coalesce(v.vault_value,0) as vault_value,
           coalesce(v.market_value,0) as market_value,
           coalesce(v.secret_count,0) as secret_count,
           coalesce(v.illustration_count,0) as illustration_count,
           coalesce(v.ultra_count,0) as ultra_count,
           coalesce(v.rare_count,0) as rare_count,
           coalesce(v.sets_touched,0) as sets_touched,
           coalesce(o.opens,0) as opens,
           coalesce(o.opens_30d,0) as opens_30d,
           o.last_open_at,
           coalesce(g.gained_30d,0) as gained_30d,
           coalesce(g.spent_30d,0) as spent_30d,
           b.best_card_name, b.best_card_image, b.best_card_value, b.best_card_tier, b.best_card_market
    from tcg_profiles p
    left join (
      select vi.user_id,
             count(*) filter (where vi.status='in_vault') as cards,
             coalesce(sum(vi.buyback_points_snapshot) filter (where vi.status='in_vault'),0) as vault_value,
             coalesce(sum(c.market_price_thb) filter (where vi.status='in_vault' and c.price_source like 'tcgdex market%'),0) as market_value,
             count(*) filter (where vi.status='in_vault' and vi.rarity_tier='secret') as secret_count,
             count(*) filter (where vi.status='in_vault' and vi.rarity_tier='illustration') as illustration_count,
             count(*) filter (where vi.status='in_vault' and vi.rarity_tier='ultra') as ultra_count,
             count(*) filter (where vi.status='in_vault' and vi.rarity_tier='rare') as rare_count,
             count(distinct c.set_id) filter (where vi.status='in_vault') as sets_touched
      from tcg_vault_items vi left join tcg_cards c on c.id = vi.card_id
      group by vi.user_id
    ) v on v.user_id = p.id
    left join (
      select po.user_id,
             coalesce(sum(po.quantity),0) as opens,
             coalesce(sum(po.quantity) filter (where po.created_at >= now() - interval '30 days'),0) as opens_30d,
             max(po.created_at) as last_open_at
      from tcg_pack_opens po group by po.user_id
    ) o on o.user_id = p.id
    left join (
      select l.user_id,
             coalesce(sum(l.delta_points) filter (where l.delta_points > 0 and l.created_at >= now() - interval '30 days'),0) as gained_30d,
             coalesce(sum(-l.delta_points) filter (where l.delta_points < 0 and l.created_at >= now() - interval '30 days'),0) as spent_30d
      from tcg_ledger l group by l.user_id
    ) g on g.user_id = p.id
    left join lateral (
      select c2.name as best_card_name, c2.image_small as best_card_image,
             vi2.buyback_points_snapshot as best_card_value, vi2.rarity_tier as best_card_tier,
             case when c2.price_source like 'tcgdex market%' then c2.market_price_thb end as best_card_market
      from tcg_vault_items vi2 join tcg_cards c2 on c2.id = vi2.card_id
      where vi2.user_id = p.id and vi2.status = 'in_vault'
      order by case when c2.price_source like 'tcgdex market%' then c2.market_price_thb else vi2.buyback_points_snapshot end desc nulls last
      limit 1
    ) b on true
    where p.status = 'active' and p.role = 'customer'
    order by coalesce(v.market_value,0) desc, coalesce(v.vault_value,0) desc
    limit greatest(1, least(100, p_limit))
  ) x;
$$;
