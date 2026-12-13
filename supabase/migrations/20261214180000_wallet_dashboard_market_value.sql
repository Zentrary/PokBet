-- The wallet dashboard's "vault value" tile shows what the collection is worth on the real
-- market (฿), with the buyback points as the hint, and the vault rank is computed from the
-- same market value so it agrees with the leaderboard.
--
-- Everything else in this function is unchanged from the previous definition.

create or replace function public.tcg_wallet_dashboard()
returns jsonb
language sql
security definer
set search_path to 'public','pg_temp'
as $$
  select jsonb_build_object(
    'balance', (select coalesce(w.balance_points,0) from tcg_wallets w where w.user_id = auth.uid()),
    'lifetime_topped_up', (select coalesce(w.lifetime_topped_up,0) from tcg_wallets w where w.user_id = auth.uid()),
    'tx_count', (select count(*) from tcg_ledger l where l.user_id = auth.uid()),
    'tx_count_30d', (select count(*) from tcg_ledger l where l.user_id = auth.uid() and l.created_at >= now() - interval '30 days'),
    'in_30d', (select coalesce(sum(l.delta_points),0) from tcg_ledger l where l.user_id = auth.uid() and l.delta_points > 0 and l.created_at >= now() - interval '30 days'),
    'out_30d', (select coalesce(sum(-l.delta_points),0) from tcg_ledger l where l.user_id = auth.uid() and l.delta_points < 0 and l.created_at >= now() - interval '30 days'),
    'in_all', (select coalesce(sum(l.delta_points),0) from tcg_ledger l where l.user_id = auth.uid() and l.delta_points > 0),
    'out_all', (select coalesce(sum(-l.delta_points),0) from tcg_ledger l where l.user_id = auth.uid() and l.delta_points < 0),
    'kinds', (
      select coalesce(jsonb_object_agg(s.k, s.v), '{}'::jsonb) from (
        select l.kind as k,
               jsonb_build_object(
                 'all', coalesce(sum(l.delta_points),0),
                 'd30', coalesce(sum(l.delta_points) filter (where l.created_at >= now() - interval '30 days'),0),
                 'n', count(*)
               ) as v
        from tcg_ledger l where l.user_id = auth.uid() group by l.kind
      ) s
    ),
    'series', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'd', to_char(day.day, 'YYYY-MM-DD'),
               'in', coalesce(g.i, 0),
               'out', coalesce(g.o, 0)) order by day.day), '[]'::jsonb)
      from generate_series(date_trunc('day', now()) - interval '13 days', date_trunc('day', now()), interval '1 day') as day(day)
      left join (
        select date_trunc('day', l.created_at) as dd,
               sum(l.delta_points) filter (where l.delta_points > 0) as i,
               sum(-l.delta_points) filter (where l.delta_points < 0) as o
        from tcg_ledger l
        where l.user_id = auth.uid() and l.created_at >= date_trunc('day', now()) - interval '13 days'
        group by 1
      ) g on g.dd = day.day
    ),
    'vault', (
      select jsonb_build_object(
        'cards', count(*) filter (where vi.status = 'in_vault'),
        'value', coalesce(sum(vi.buyback_points_snapshot) filter (where vi.status = 'in_vault'), 0),
        'market_value', coalesce(sum(c.market_price_thb) filter (where vi.status = 'in_vault' and c.price_source like 'tcgdex market%'), 0),
        'sold', count(*) filter (where vi.status = 'buyback_sold'),
        'shipping', count(*) filter (where vi.status in ('shipping_pending','shipped')),
        'chase', count(*) filter (where vi.status = 'in_vault' and vi.rarity_tier in ('secret','illustration'))
      ) from tcg_vault_items vi left join tcg_cards c on c.id = vi.card_id where vi.user_id = auth.uid()
    ),
    'withdrawals', (
      select jsonb_build_object(
        'pending', count(*) filter (where wd.status = 'pending'),
        'pending_amount', coalesce(sum(wd.amount_thb) filter (where wd.status = 'pending'), 0),
        'paid', count(*) filter (where wd.status = 'paid'),
        'paid_amount', coalesce(sum(wd.amount_thb) filter (where wd.status = 'paid'), 0),
        'rejected', count(*) filter (where wd.status = 'rejected'),
        'cancelled', count(*) filter (where wd.status = 'cancelled')
      ) from public.tcg_withdrawals wd where wd.user_id = auth.uid()
    ),
    'topups', (
      select jsonb_build_object(
        'pending', count(*) filter (where tp.status = 'pending'),
        'approved', count(*) filter (where tp.status = 'approved'),
        'approved_thb', coalesce(sum(tp.amount_thb) filter (where tp.status = 'approved'), 0)
      ) from tcg_topups tp where tp.user_id = auth.uid()
    ),
    'vault_rank', (
      select count(*) + 1 from (
        select vi.user_id, coalesce(sum(c.market_price_thb) filter (where c.price_source like 'tcgdex market%'),0) as vv
        from tcg_vault_items vi left join tcg_cards c on c.id = vi.card_id
        where vi.status = 'in_vault' group by vi.user_id
      ) z
      where z.vv > (select coalesce(sum(c2.market_price_thb) filter (where c2.price_source like 'tcgdex market%'),0)
                      from tcg_vault_items vi2 left join tcg_cards c2 on c2.id = vi2.card_id
                     where vi2.user_id = auth.uid() and vi2.status = 'in_vault')
    ),
    'recent', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', r.id, 'delta_points', r.delta_points, 'balance_after', r.balance_after,
               'kind', r.kind, 'note', r.note, 'created_at', r.created_at) order by r.created_at desc), '[]'::jsonb)
      from (select l.* from tcg_ledger l where l.user_id = auth.uid() order by l.created_at desc limit 6) r
    )
  );
$$;
